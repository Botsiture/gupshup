/* eslint-disable @typescript-eslint/no-explicit-any */
import { and, eq, or } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { commentLikes, comments, likes, postMedia, posts, saves, savedAudios, notInterestedPosts, postPollVotes, postViews } from "@/db/schema";
import { HttpError, canViewPost, listPosts, mentionNotify, mutedPostFilter, notify, q, q1, userSettings, visible } from "./q";
import { route } from "./registry";

const mediaOk = (u: unknown) => typeof u === "string" && (u.startsWith("/api/media/") || /^https:\/\//.test(u));
const FILTERS = ["none", "glow", "noir", "warm", "cool", "fade", "pop", "dream"];

/* ---------------- feeds ---------------- */
route("GET", "/feed", async (c) => {
  const v = c.me.id;
  const cur = Number(c.query.get("cursor") || 0);
  const favoritesOnly = c.query.get("favorites") === "1";
  const items = await listPosts(
    v,
    // Own + followed authors (Instagram's feed rule; reposts were removed from Pixora).
    sql`((p.user_id=${v} or exists(select 1 from follows f where f.follower_id=${v} and f.following_id=p.user_id and f.status='accepted')))
      and (${cur}=0 or p.id<${cur}) and ${mutedPostFilter(v)}
      ${favoritesOnly ? sql`and exists(select 1 from favorites fav where fav.user_id=${v} and fav.favorite_id=p.user_id)` : sql``}`,
    sql`p.id desc`,
    8,
  );
  return { items, next: items.length === 8 ? items[items.length - 1].id : null };
});

route("GET", "/explore", async (c) => {
  const v = c.me.id;
  const off = Number(c.query.get("cursor") || 0);
  const items = await listPosts(
    v,
    sql`p.user_id<>${v} and ${mutedPostFilter(v)}`,
    sql`((select count(*) from likes l2 where l2.post_id=p.id)*3 + (select count(*) from comments c2 where c2.post_id=p.id)*5) desc, p.id desc`,
    18,
    off,
  );
  return { items, next: items.length === 18 ? off + 18 : null };
});

route("GET", "/clips", async (c) => {
  const off = Number(c.query.get("cursor") || 0);
  const items = await listPosts(c.me.id, sql`p.kind='reel' and ${mutedPostFilter(c.me.id)}`, sql`p.id desc`, 6, off);
  return { items, next: items.length === 6 ? off + 6 : null };
});

route("GET", "/tags/:tag", async (c) => {
  const tag = c.params.tag.toLowerCase().replace(/[^a-z0-9_]/g, "");
  const off = Number(c.query.get("cursor") || 0);
  const items = await listPosts(c.me.id, sql`p.caption ~* ${"#" + tag + "([^[:alnum:]_]|$)"}`, sql`p.id desc`, 18, off);
  const n = await q1(sql`select count(*)::int as n from posts p where p.caption ~* ${"#" + tag + "([^[:alnum:]_]|$)"}`);
  return { tag, count: n?.n ?? 0, items, next: items.length === 18 ? off + 18 : null };
});

function audioWhere(viewerId: number, label: string) {
  const original = label.startsWith("original:");
  const owner = original ? label.slice("original:".length).toLowerCase().slice(0, 24) : "";
  const sourcePostId = original && /^\d+$/.test(owner) ? Number(owner) : 0;
  return original
    ? sourcePostId > 0
      ? sql`p.kind='reel' and (p.id=${sourcePostId} or p.metadata->>'audioSourcePostId'=${String(sourcePostId)}) and ${mutedPostFilter(viewerId)}`
      : sql`p.kind='reel' and coalesce(nullif(trim(p.metadata->>'audioLabel'),''),'')='' and lower(u.username)=${owner} and ${mutedPostFilter(viewerId)}`
    : sql`p.kind='reel' and p.metadata->>'audioLabel'=${label} and ${mutedPostFilter(viewerId)}`;
}

const audioAudience = (viewerId: number) => sql`(
  coalesce(p.metadata->>'audience','everyone') <> 'followers'
  or p.user_id=${viewerId}
  or exists(select 1 from follows af where af.follower_id=${viewerId} and af.following_id=p.user_id and af.status='accepted')
)`;

route("GET", "/audio/:label", async (c) => {
  const label = String(c.params.label || "").trim().slice(0, 160);
  if (!label) throw new HttpError(400, "Audio label is required.");
  const original = label.startsWith("original:");
  const requestedSourceId = original && /^\d+$/.test(label.slice("original:".length)) ? Number(label.slice("original:".length)) : 0;
  const where = audioWhere(c.me.id, label);
  const rawOffset = Number(c.query.get("cursor") || 0);
  const offset = Number.isFinite(rawOffset) ? Math.max(0, Math.floor(rawOffset)) : 0;
  const items = await listPosts(c.me.id, where, requestedSourceId
    ? sql`(p.id=${requestedSourceId}) desc, p.id desc`
    : sql`p.id desc`, 18, offset);
  const count = await q1<{ n: number }>(sql`
    select count(*)::int as n from posts p join users u on u.id=p.user_id
    where ${where} and ${visible(c.me.id)} and ${audioAudience(c.me.id)}
  `);
  const exactSource = requestedSourceId ? items.find((post) => post.id === requestedSourceId) : undefined;
  const source = exactSource ?? items[0] ?? null;
  const saved = !!(await q1(sql`select 1 from saved_audios where user_id=${c.me.id} and audio_key=${label}`));
  return {
    audio: original ? `Original audio · ${source?.username ?? label.slice("original:".length)}` : label,
    audioKey: label,
    saved,
    sourceUser: source ? { username: source.username, name: source.name, avatarUrl: source.avatarUrl } : null,
    count: count?.n ?? 0,
    items,
    next: items.length === 18 ? offset + 18 : null,
  };
});

route("POST", "/audio/:label/save", async (c) => {
  const label = String(c.params.label || "").trim().slice(0, 160);
  if (!label) throw new HttpError(400, "Audio label is required.");
  const available = await q1(sql`
    select p.id from posts p join users u on u.id=p.user_id
    where ${audioWhere(c.me.id, label)} and ${visible(c.me.id)} and ${audioAudience(c.me.id)}
    order by p.id desc limit 1
  `);
  if (!available) throw new HttpError(404, "This audio is no longer available.");
  const on = c.body.on !== false;
  if (on) {
    await db.insert(savedAudios).values({ userId: c.me.id, audioKey: label }).onConflictDoNothing();
  } else {
    await db.delete(savedAudios).where(and(eq(savedAudios.userId, c.me.id), eq(savedAudios.audioKey, label)));
  }
  return { saved: on };
});

route("GET", "/saved/audio", async (c) => {
  const records = await q<{ audioKey: string; createdAt: string }>(sql`
    select audio_key as "audioKey", created_at as "createdAt"
    from saved_audios where user_id=${c.me.id}
    order by created_at desc limit 200
  `);
  const items = await Promise.all(records.map(async (record) => {
    const original = record.audioKey.startsWith("original:");
    const requestedSourceId = original && /^\d+$/.test(record.audioKey.slice("original:".length))
      ? Number(record.audioKey.slice("original:".length)) : 0;
    const where = audioWhere(c.me.id, record.audioKey);
    const sourceRows = await listPosts(c.me.id, where, requestedSourceId
      ? sql`(p.id=${requestedSourceId}) desc, p.id desc`
      : sql`p.id desc`, 1);
    const source = sourceRows[0];
    if (!source) return null;
    const count = await q1<{ n: number }>(sql`
      select count(*)::int as n from posts p join users u on u.id=p.user_id
      where ${where} and ${visible(c.me.id)} and ${audioAudience(c.me.id)}
    `);
    return {
      audioKey: record.audioKey,
      title: original ? `Original audio · ${source.username}` : record.audioKey,
      count: count?.n ?? 0,
      username: source.username,
      name: source.name,
      avatarUrl: source.avatarUrl,
      createdAt: record.createdAt,
    };
  }));
  return { items: items.filter((item): item is NonNullable<typeof item> => item !== null) };
});

/* ---------------- posts ---------------- */
route("POST", "/posts", async (c) => {
  const b = c.body;
  const kind = b.kind === "reel" ? "reel" : "post";
  const media: { url: string; type: string }[] = Array.isArray(b.media) ? b.media.slice(0, 10) : [];
  if (!media.length || !media.every((m) => mediaOk(m.url))) throw new HttpError(400, "Add at least one photo or video.");
  if (kind === "reel" && media[0].type !== "video") throw new HttpError(400, "A video is required for a clip.");
  const caption = String(b.caption || "").slice(0, 2200);
  const rawMetadata = b.metadata && typeof b.metadata === "object" && !Array.isArray(b.metadata) ? b.metadata as Record<string, unknown> : {};
  const rawLink = typeof rawMetadata.externalLink === "string" ? rawMetadata.externalLink.trim().slice(0, 500) : "";
  let externalLink = "";
  try {
    const parsed = new URL(rawLink);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") externalLink = parsed.toString();
  } catch {}
  const rawProduct = rawMetadata.productTag && typeof rawMetadata.productTag === "object" && !Array.isArray(rawMetadata.productTag)
    ? rawMetadata.productTag as Record<string, unknown>
    : null;
  let productTag: { name: string; price: string; url: string } | null = null;
  if (rawProduct) {
    const name = typeof rawProduct.name === "string" ? rawProduct.name.trim().slice(0, 80) : "";
    const price = typeof rawProduct.price === "string" ? rawProduct.price.trim().slice(0, 40) : "";
    const rawProductUrl = typeof rawProduct.url === "string" ? rawProduct.url.trim().slice(0, 500) : "";
    try {
      const parsedProductUrl = new URL(rawProductUrl);
      if (name && parsedProductUrl.protocol === "https:" && !parsedProductUrl.username && !parsedProductUrl.password) {
        productTag = { name, price, url: parsedProductUrl.toString() };
      }
    } catch {}
  }
  const pollQuestion = typeof rawMetadata.pollQuestion === "string" ? rawMetadata.pollQuestion.trim().slice(0, 120) : "";
  const pollOptions = Array.isArray(rawMetadata.pollOptions)
    ? rawMetadata.pollOptions.map((option: unknown) => String(option).trim().slice(0, 60)).filter(Boolean).slice(0, 4)
    : [];
  const metadata = {
    audience: rawMetadata.audience === "followers" ? "followers" : "everyone",
    externalLink,
    productTag,
    aiLabel: rawMetadata.aiLabel === true,
    hideShareCount: rawMetadata.hideShareCount === true,
    prompt: typeof rawMetadata.prompt === "string" ? rawMetadata.prompt.trim().slice(0, 160) : "",
    overlayText: typeof rawMetadata.overlayText === "string" ? rawMetadata.overlayText.slice(0, 140) : "",
    taggedUsernames: Array.isArray(rawMetadata.taggedUsernames) ? rawMetadata.taggedUsernames.map((x: unknown) => String(x).toLowerCase()).filter((x: string) => /^[a-z0-9_.]{3,24}$/.test(x)).slice(0, 10) : [],
    pollQuestion: pollOptions.length >= 2 ? pollQuestion : "",
    pollOptions: pollOptions.length >= 2 ? pollOptions : [],
    audioLabel: typeof rawMetadata.audioLabel === "string" ? rawMetadata.audioLabel.slice(0, 80) : "",
    audioUrl: typeof rawMetadata.audioUrl === "string" && mediaOk(rawMetadata.audioUrl) ? rawMetadata.audioUrl : "",
    audioSourcePostId: Number.isInteger(Number(rawMetadata.audioSourcePostId)) && Number(rawMetadata.audioSourcePostId) > 0 ? Number(rawMetadata.audioSourcePostId) : 0,
    ...(kind === "post" ? { aspect: rawMetadata.aspect === "4:5" ? "4:5" : "1:1" } : {}),
  };
  const [p] = await db
    .insert(posts)
    .values({
      userId: c.me.id,
      kind,
      caption,
      location: b.location ? String(b.location).slice(0, 80) : null,
      filter: FILTERS.includes(b.filter) ? b.filter : "none",
      commentsOff: !!b.commentsOff,
      hideLikes: !!b.hideLikes,
      metadata,
    })
    .returning({ id: posts.id });
  await db.insert(postMedia).values(media.map((m, i) => ({ postId: p.id, url: m.url, type: m.type === "video" ? "video" : "image", position: i })));
  await mentionNotify(caption, c.me.id, p.id);
  return { id: p.id };
});

route("POST", "/posts/:id/poll-vote", async (c) => {
  const id = Number(c.params.id);
  if (!(await canViewPost(c.me.id, id))) throw new HttpError(404, "Post not found");
  const post = await q1<{ options: string[] }>(sql`
    select metadata->'pollOptions' as options from posts where id=${id}
  `);
  const options = Array.isArray(post?.options) ? post.options : [];
  const choice = Number(c.body.optionIndex);
  if (options.length < 2 || options.length > 4 || !Number.isInteger(choice) || choice < 0 || choice >= options.length) {
    throw new HttpError(400, "This poll is not available.");
  }
  await db.insert(postPollVotes).values({ postId: id, userId: c.me.id, optionIndex: choice })
    .onConflictDoUpdate({ target: [postPollVotes.postId, postPollVotes.userId], set: { optionIndex: choice, createdAt: new Date() } });
  const counts = await q<{ optionIndex: number; n: number }>(sql`
    select option_index as "optionIndex", count(*)::int as n
    from post_poll_votes where post_id=${id} group by option_index
  `);
  const totals = Array.from({ length: options.length }, (_, index) => counts.find((row) => row.optionIndex === index)?.n ?? 0);
  return { myVote: choice, counts: totals };
});

route("GET", "/posts/:id", async (c) => {
  const [post] = await listPosts(c.me.id, sql`p.id=${Number(c.params.id)}`, sql`p.id`, 1);
  if (!post) throw new HttpError(404, "Post not found or private");
  return { post };
});

route("POST", "/posts/:id/view", async (c) => {
  const id = Number(c.params.id);
  if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(400, "Invalid clip.");
  if (!(await canViewPost(c.me.id, id))) throw new HttpError(404, "Clip not found.");
  const post = await q1<{ kind: string }>(sql`select kind from posts where id=${id}`);
  if (post?.kind !== "reel") throw new HttpError(400, "Views are only tracked for clips.");
  const sessionId = String(c.body.sessionId ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sessionId)) {
    throw new HttpError(400, "Invalid view session.");
  }
  await db.insert(postViews).values({ postId: id, userId: c.me.id, sessionId }).onConflictDoNothing();
  const total = await q1<{ n: number }>(sql`select count(*)::int as n from post_views where post_id=${id}`);
  return { viewCount: total?.n ?? 0 };
});

route("PATCH", "/posts/:id", async (c) => {
  const id = Number(c.params.id);
  const patch: Partial<typeof posts.$inferInsert> = {};
  if (typeof c.body.caption === "string") patch.caption = c.body.caption.slice(0, 2200);
  if (typeof c.body.commentsOff === "boolean") {
    patch.commentsOff = c.body.commentsOff;
    if (c.body.commentsOff) patch.commentsLimited = false;
  }
  if (typeof c.body.commentsLimited === "boolean") {
    patch.commentsLimited = c.body.commentsLimited;
    if (c.body.commentsLimited) patch.commentsOff = false;
  }
  if (typeof c.body.hideLikes === "boolean") patch.hideLikes = c.body.hideLikes;
  const r = await db.update(posts).set(patch).where(and(eq(posts.id, id), eq(posts.userId, c.me.id))).returning({ id: posts.id });
  if (!r.length) throw new HttpError(403, "You don't own this post");
  return { ok: true };
});

/* Instagram: pin up to 3 posts to the top of your profile grid */
route("POST", "/posts/:id/pin", async (c) => {
  const id = Number(c.params.id);
  const on = c.body.on !== false;
  const post = await q1(sql`select id, user_id as u, is_pinned as pinned from posts where id=${id}`);
  if (!post) throw new HttpError(404, "Post not found");
  if (post.u !== c.me.id) throw new HttpError(403, "You don't own this post");
  if (on && !post.pinned) {
    const n = await q1<{ n: number }>(sql`select count(*)::int as n from posts where user_id=${c.me.id} and is_pinned`);
    if ((n?.n ?? 0) >= 3) throw new HttpError(400, "You can pin up to 3 posts.");
  }
  await db.update(posts).set({ isPinned: on }).where(eq(posts.id, id));
  return { isPinned: on };
});

/* Instagram: share count ticks up when a post is sent or its link copied */
route("POST", "/posts/:id/share", async (c) => {
  const id = Number(c.params.id);
  if (!(await canViewPost(c.me.id, id))) throw new HttpError(404, "Post not found");
  const r = await db.execute(sql`update posts set share_count = share_count + 1 where id=${id} returning share_count as n`);
  const n = (r.rows[0] as { n?: number } | undefined)?.n;
  return { shareCount: n ?? 0 };
});

route("DELETE", "/posts/:id", async (c) => {
  const r = await db.delete(posts).where(and(eq(posts.id, Number(c.params.id)), eq(posts.userId, c.me.id))).returning({ id: posts.id });
  if (!r.length) throw new HttpError(403, "You don't own this post");
  await db.execute(sql`delete from notifications where post_id=${Number(c.params.id)}`);
  return { ok: true };
});

route("POST", "/posts/:id/like", async (c) => {
  const id = Number(c.params.id);
  if (!(await canViewPost(c.me.id, id))) throw new HttpError(404, "Post not found");
  if (c.body.on === false) {
    await db.delete(likes).where(and(eq(likes.postId, id), eq(likes.userId, c.me.id)));
    await db.execute(sql`delete from notifications where actor_id=${c.me.id} and post_id=${id} and type='like'`);
  } else {
    const ins = await db.insert(likes).values({ postId: id, userId: c.me.id }).onConflictDoNothing().returning({ p: likes.postId });
    if (ins.length) {
      const owner = await q1(sql`select user_id as u from posts where id=${id}`);
      if (owner) await notify(owner.u, c.me.id, "like", { postId: id });
    }
  }
  const n = await q1(sql`select count(*)::int as n from likes where post_id=${id}`);
  return { liked: c.body.on !== false, likeCount: n?.n ?? 0 };
});

route("POST", "/posts/:id/save", async (c) => {
  const id = Number(c.params.id);
  if (c.body.on === false) await db.delete(saves).where(and(eq(saves.postId, id), eq(saves.userId, c.me.id)));
  else if (await canViewPost(c.me.id, id)) await db.insert(saves).values({ postId: id, userId: c.me.id }).onConflictDoNothing();
  return { saved: c.body.on !== false };
});

route("POST", "/posts/:id/not-interested", async (c) => {
  const id = Number(c.params.id);
  if (!Number.isSafeInteger(id) || id <= 0 || !(await canViewPost(c.me.id, id))) throw new HttpError(404, "Reel not found");
  const post = await q1<{ kind: string }>(sql`select kind from posts where id=${id}`);
  if (post?.kind !== "reel") throw new HttpError(400, "This action is only available for reels");
  await db.insert(notInterestedPosts).values({ userId: c.me.id, postId: id }).onConflictDoNothing();
  return { hidden: true };
});

route("GET", "/posts/:id/likes", async (c) => {
  const v = c.me.id;
  const id = Number(c.params.id);
  if (!(await canViewPost(v, id))) throw new HttpError(404, "Post not found");

  const search = String(c.query.get("q") || "").trim().slice(0, 60);
  const needle = search.replace(/[\\%_]/g, "\\$&");
  const cursorParts = String(c.query.get("cursor") || "").split("|");
  const cursorAt = cursorParts.length === 2 ? new Date(cursorParts[0]) : null;
  const cursorUserId = Number(cursorParts[1]);
  const hasCursor = !!cursorAt && !Number.isNaN(cursorAt.getTime()) && Number.isSafeInteger(cursorUserId) && cursorUserId > 0;
  const cursorWhere = hasCursor
    ? sql`(l.created_at, l.user_id) < (${cursorAt}, ${cursorUserId})`
    : sql`true`;
  const searchWhere = search
    ? sql`(u.username ILIKE ${"%" + needle + "%"} OR u.name ILIKE ${"%" + needle + "%"})`
    : sql`true`;

  const items = await q(sql`
    select u.id, u.username, u.name, u.avatar_url as "avatarUrl", u.is_verified as verified, u.is_private as "isPrivate",
      coalesce((select f.status from follows f where f.follower_id=${v} and f.following_id=u.id),'none') as rel,
      (u.id=${v}) as "isMe", l.created_at as "likedAt"
    from likes l join users u on u.id=l.user_id
    where l.post_id=${id} and ${searchWhere} and ${cursorWhere}
    order by l.created_at desc, l.user_id desc
    limit 40
  `);
  const total = await q1<{ n: number }>(sql`
    select count(*)::int as n from likes l join users u on u.id=l.user_id
    where l.post_id=${id} and ${searchWhere}
  `);
  const last = items[items.length - 1];
  const next = items.length === 40 && last ? `${last.likedAt}|${last.id}` : null;
  return { items: items.map(({ likedAt: _likedAt, ...item }) => item), total: total?.n ?? 0, next };
});

/* ---------------- comments ---------------- */
route("GET", "/posts/:id/comments", async (c) => {
  const v = c.me.id;
  const id = Number(c.params.id);
  if (!(await canViewPost(v, id))) throw new HttpError(404, "Post not found");
  const items = await q(sql`
    select c.id, c.parent_id as "parentId", c.body, c.media_url as "mediaUrl", c.edited_at as "editedAt",
      c.created_at as "createdAt", u.id as "userId", u.username, u.avatar_url as "avatarUrl", u.is_verified as verified,
      c.user_id = (select user_id from posts p2 where p2.id=c.post_id) as "isAuthor",
      (select count(*) from comment_likes cl where cl.comment_id=c.id)::int as "likeCount",
      exists(select 1 from comment_likes cl where cl.comment_id=c.id and cl.user_id=${v}) as liked
    from comments c join users u on u.id=c.user_id where c.post_id=${id}
      and not exists(select 1 from blocks b where (b.blocker_id=${v} and b.blocked_id=u.id) or (b.blocker_id=u.id and b.blocked_id=${v}))
    order by c.id asc limit 400`);
  return { items };
});

route("POST", "/posts/:id/comments", async (c) => {
  const id = Number(c.params.id);
  const body = String(c.body.body || "").trim().slice(0, 1000);
  const mediaUrl = typeof c.body.mediaUrl === "string" && mediaOk(c.body.mediaUrl) ? c.body.mediaUrl : null;
  if (!body && !mediaUrl) throw new HttpError(400, "Please enter a comment.");
  if (!(await canViewPost(c.me.id, id))) throw new HttpError(404, "Post not found");
  const post = await q1(sql`select user_id as u, comments_off as off, comments_limited as limited from posts where id=${id}`);
  if (post.off) throw new HttpError(403, "Comments are turned off for this post.");
  if (post.limited && post.u !== c.me.id) {
    // Instagram's "limited" comments: only accounts in the author's follow circle can comment.
    const inCircle = await q1(sql`
      select 1 from follows where status='accepted' and (
        (follower_id=${c.me.id} and following_id=${post.u}) or (follower_id=${post.u} and following_id=${c.me.id})
      ) limit 1`);
    if (!inCircle) throw new HttpError(403, "Comments on this post have been limited.");
  }
  if (post.u !== c.me.id) {
    const owner = await userSettings(post.u);
    if (owner.allowComments === false) throw new HttpError(403, "Comments are turned off for this account.");
  }
  let parentId: number | null = null;
  let parentUser: number | null = null;
  if (c.body.parentId) {
    const par = await q1(sql`select id, parent_id as pid, user_id as u from comments where id=${Number(c.body.parentId)} and post_id=${id}`);
    if (par) {
      parentId = par.pid ?? par.id; // keep threads one level deep
      parentUser = par.u;
    }
  }
  const [row] = await db.insert(comments).values({ postId: id, userId: c.me.id, parentId, body, mediaUrl }).returning();
  const skip: number[] = [];
  if (parentUser && parentUser !== post.u) {
    await notify(parentUser, c.me.id, "reply", { postId: id, commentId: row.id, text: body });
    skip.push(parentUser);
  }
  await notify(post.u, c.me.id, "comment", { postId: id, commentId: row.id, text: body });
  skip.push(post.u);
  await mentionNotify(body, c.me.id, id, row.id, skip);
  return {
    comment: {
      id: row.id,
      parentId: row.parentId,
      body: row.body,
      mediaUrl: row.mediaUrl,
      editedAt: null,
      isAuthor: c.me.id === post.u,
      createdAt: row.createdAt,
      userId: c.me.id,
      username: c.me.username,
      avatarUrl: c.me.avatarUrl,
      verified: c.me.isVerified,
      likeCount: 0,
      liked: false,
    },
  };
});

/* Instagram: edit your own comment (shows an "Edited" badge afterwards) */
route("PATCH", "/comments/:id", async (c) => {
  const id = Number(c.params.id);
  const body = String(c.body.body || "").trim().slice(0, 1000);
  if (!body) throw new HttpError(400, "Please enter a comment.");
  const cm = await q1<{ u: number; owner: number; likeCount: number; liked: boolean }>(sql`
    select c.user_id as u, p.user_id as owner,
      (select count(*) from comment_likes cl where cl.comment_id=c.id)::int as "likeCount",
      exists(select 1 from comment_likes cl where cl.comment_id=c.id and cl.user_id=${c.me.id}) as liked
    from comments c join posts p on p.id=c.post_id where c.id=${id}`);
  if (!cm) throw new HttpError(404, "Comment not found");
  if (cm.u !== c.me.id) throw new HttpError(403, "You don't own this comment");
  const [row] = await db.update(comments)
    .set({ body, editedAt: new Date() })
    .where(eq(comments.id, id))
    .returning();
  return {
    comment: {
      id: row.id,
      parentId: row.parentId ?? null,
      body: row.body,
      mediaUrl: row.mediaUrl,
      editedAt: row.editedAt,
      isAuthor: cm.u === cm.owner,
      createdAt: row.createdAt,
      userId: c.me.id,
      username: c.me.username,
      avatarUrl: c.me.avatarUrl,
      verified: c.me.isVerified,
      likeCount: cm.likeCount,
      liked: cm.liked,
    },
  };
});

route("DELETE", "/comments/:id", async (c) => {
  const id = Number(c.params.id);
  const cm = await q1(sql`select c.id, c.user_id as u, p.user_id as owner from comments c join posts p on p.id=c.post_id where c.id=${id}`);
  if (!cm) return { ok: true };
  if (cm.u !== c.me.id && cm.owner !== c.me.id) throw new HttpError(403, "You don't own this comment");
  await db.delete(comments).where(or(eq(comments.id, id), eq(comments.parentId, id)));
  await db.execute(sql`delete from notifications where comment_id=${id}`);
  return { ok: true };
});

route("POST", "/comments/:id/like", async (c) => {
  const id = Number(c.params.id);
  if (c.body.on === false) await db.delete(commentLikes).where(and(eq(commentLikes.commentId, id), eq(commentLikes.userId, c.me.id)));
  else {
    const ins = await db.insert(commentLikes).values({ commentId: id, userId: c.me.id }).onConflictDoNothing().returning({ c: commentLikes.commentId });
    const cm = await q1(sql`select user_id as u, post_id as p from comments where id=${id}`);
    if (ins.length && cm) await notify(cm.u, c.me.id, "comment_like", { postId: cm.p, commentId: id });
  }
  const n = await q1(sql`select count(*)::int as n from comment_likes where comment_id=${id}`);
  return { liked: c.body.on !== false, likeCount: n?.n ?? 0 };
});
