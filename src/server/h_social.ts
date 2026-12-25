/* eslint-disable @typescript-eslint/no-explicit-any */
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { conversations, highlightStories, highlightStoryViews, highlights, messageReactions, messages, reports, stories, storyViews } from "@/db/schema";
import { HttpError, canViewPost, notify, q, q1, relOf, storyAudienceOk, userRow, userSettings, visible, w1 } from "./q";
import { sendPushToUser } from "./push";
import { route } from "./registry";

/* ---------------- stories (vibes) ---------------- */
const storyCols = (v: number) => sql`
  s.id, s.url, s.type, s.text, s.bg, s.created_at as "createdAt", s.expires_at as "expiresAt",
  u.id as "userId", u.username, u.name, u.avatar_url as "avatarUrl",
  exists(select 1 from favorites fav where fav.user_id=${v} and fav.favorite_id=u.id) as favorite,
  exists(select 1 from close_friends cf where cf.user_id=u.id and cf.friend_id=${v}) as "closeFriend",
  exists(select 1 from story_views sv where sv.story_id=s.id and sv.user_id=${v}) as seen,
  coalesce((select sv.liked from story_views sv where sv.story_id=s.id and sv.user_id=${v}),false) as liked,
  (select count(*) from story_views sv where sv.story_id=s.id)::int as "viewCount"`;

function group(rows: any[], v: number) {
  const m = new Map<number, any>();
  for (const r of rows) {
    let g = m.get(r.userId);
    if (!g) {
      g = { user: { id: r.userId, username: r.username, name: r.name, avatarUrl: r.avatarUrl }, isMe: r.userId === v, favorite: !!r.favorite, closeFriend: !!r.closeFriend, stories: [] };
      m.set(r.userId, g);
    }
    g.stories.push({ id: r.id, url: r.url, type: r.type, text: r.text, bg: r.bg, createdAt: r.createdAt, seen: r.seen, liked: r.liked, viewCount: r.viewCount });
  }
  return [...m.values()].map((g) => ({ ...g, allSeen: g.stories.every((s: any) => s.seen) }));
}

route("GET", "/stories", async (c) => {
  const v = c.me.id;
  const rows = await q(sql`
    select ${storyCols(v)} from stories s join users u on u.id=s.user_id
    where s.expires_at>now() and (u.id=${v} or exists(select 1 from follows f where f.follower_id=${v} and f.following_id=u.id and f.status='accepted'))
      and not exists(select 1 from blocks b where (b.blocker_id=${v} and b.blocked_id=u.id) or (b.blocker_id=u.id and b.blocked_id=${v}))
      and not exists(select 1 from mutes mu where mu.user_id=${v} and mu.muted_id=u.id)
      and ${storyAudienceOk(v)}
    order by s.id asc`);
  const groups = group(rows, v);
  const mine = groups.find((g) => g.isMe) ?? { user: { id: v, username: c.me.username, name: c.me.name, avatarUrl: c.me.avatarUrl }, isMe: true, favorite: false, closeFriend: false, stories: [], allSeen: true };
  const others = groups
    .filter((g) => !g.isMe)
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || Number(a.allSeen) - Number(b.allSeen) || b.stories[b.stories.length - 1].id - a.stories[a.stories.length - 1].id);
  return { groups: [mine, ...others] };
});

route("GET", "/stories/archive", async (c) => {
  const items = await q(sql`select s.id, s.url, s.type, s.text, s.bg, s.created_at as "createdAt" from stories s where s.user_id=${c.me.id} order by s.id desc limit 60`);
  return { items };
});

route("GET", "/stories/user/:username", async (c) => {
  const v = c.me.id;
  const rows = await q(sql`
    select ${storyCols(v)} from stories s join users u on u.id=s.user_id
    where s.expires_at>now() and u.username=${c.params.username.toLowerCase()} and ${visible(v)} and ${storyAudienceOk(v)} order by s.id asc`);
  return { groups: group(rows, v) };
});

route("POST", "/stories", async (c) => {
  const type = ["image", "video", "text"].includes(c.body.type) ? c.body.type : "image";
  const url = String(c.body.url || "");
  if (type !== "text" && !url.startsWith("/api/media/")) throw new HttpError(400, "A photo or video is required");
  const text = String(c.body.text || "").slice(0, 280);
  if (type === "text" && !text.trim()) throw new HttpError(400, "Please enter a message");
  const [s] = await db
    .insert(stories)
    .values({ userId: c.me.id, url: type === "text" ? "" : url, type, text, bg: String(c.body.bg || "").slice(0, 200), expiresAt: new Date(Date.now() + 24 * 3600e3) })
    .returning({ id: stories.id });
  return { id: s.id };
});

route("POST", "/stories/:id/report", async (c) => {
  const id = Number(c.params.id);
  const story = await q1<{ id: number; userId: number }>(sql`
    select id, user_id as "userId" from stories
    where id=${id} and expires_at > now() and ${visible(c.me.id)}
  `);
  if (!story || story.userId === c.me.id) throw new HttpError(404, "Story not found.");
  const existing = await q1(sql`select 1 from reports where reporter_id=${c.me.id} and target_type='story' and target_id=${id}`);
  if (existing) return { ok: true };
  await db.insert(reports).values({
    reporterId: c.me.id,
    targetType: "story",
    targetId: id,
    reason: String(c.body.reason || "story").slice(0, 200),
  });
  return { ok: true };
});

route("POST", "/stories/:id/view", async (c) => {
  const id = Number(c.params.id);
  const s = await q1(sql`
    select s.user_id as u from stories s join users u on u.id=s.user_id
    where s.id=${id} and s.expires_at>now() and ${visible(c.me.id)} and ${storyAudienceOk(c.me.id)}
  `);
  if (s && s.u !== c.me.id) {
    await db.execute(sql`insert into story_views (story_id, user_id) values (${id}, ${c.me.id}) on conflict do nothing`);
  }
  return { ok: true, seen: !!s };
});

route("POST", "/stories/:id/like", async (c) => {
  const id = Number(c.params.id);
  const on = c.body.on !== false;
  await db.execute(sql`insert into story_views (story_id, user_id, liked) values (${id}, ${c.me.id}, ${on}) on conflict (story_id, user_id) do update set liked=${on}`);
  const s = await q1(sql`select user_id as u from stories where id=${id}`);
  if (s && on) await notify(s.u, c.me.id, "story_like");
  return { liked: on };
});

route("GET", "/stories/:id/viewers", async (c) => {
  const id = Number(c.params.id);
  const own = await q1(sql`select 1 from stories where id=${id} and user_id=${c.me.id}`);
  if (!own) throw new HttpError(403, "Only the story owner can view this.");
  const items = await q(sql`select ${userRow(c.me.id)}, sv.liked, sv.created_at as "viewedAt" from story_views sv join users u on u.id=sv.user_id where sv.story_id=${id} order by sv.created_at desc`);
  return { items };
});

route("DELETE", "/stories/:id", async (c) => {
  await db.delete(stories).where(and(eq(stories.id, Number(c.params.id)), eq(stories.userId, c.me.id)));
  return { ok: true };
});

/* ---------------- highlights ---------------- */
route("POST", "/highlights", async (c) => {
  const ids: number[] = [...new Set((Array.isArray(c.body.storyIds) ? c.body.storyIds : []).map(Number).filter((id) => Number.isSafeInteger(id) && id > 0))].slice(0, 30);
  const title = String(c.body.title || "").trim().slice(0, 20) || "Highlights";
  if (!ids.length) throw new HttpError(400, "Choose at least one story.");
  const mine = await q<{ id: number; url: string; type: string; text: string; bg: string; createdAt: string }>(sql`
    select id, url, type, text, bg, created_at as "createdAt"
    from stories
    where user_id=${c.me.id} and id in (${sql.join(ids.map((id) => sql`${id}`), sql`,`)})
    order by id
  `);
  if (mine.length !== ids.length) throw new HttpError(400, "One or more selected stories are unavailable.");
  const cover = mine.find((story) => story.url) ?? mine[0];
  const [h] = await db.insert(highlights).values({
    userId: c.me.id,
    title,
    coverUrl: cover.url,
    coverBg: cover.bg,
  }).returning({ id: highlights.id });
  await db.insert(highlightStories).values(mine.map((story) => ({
    highlightId: h.id,
    storyId: story.id,
    storyUrl: story.url,
    storyType: story.type,
    storyText: story.text,
    storyBg: story.bg,
    storyCreatedAt: new Date(story.createdAt),
  })));
  return { id: h.id };
});

route("GET", "/highlights/:id", async (c) => {
  const v = c.me.id;
  const rows = await q(sql`
    select
      hs.story_id as id,
      hs.story_url as url,
      hs.story_type as type,
      hs.story_text as text,
      hs.story_bg as bg,
      hs.story_created_at as "createdAt",
      h.user_id as "userId",
      u.username,
      u.name,
      u.avatar_url as "avatarUrl",
      exists(
        select 1 from highlight_story_views hv
        where hv.highlight_id=hs.highlight_id and hv.story_id=hs.story_id and hv.user_id=${v}
      ) as seen,
      coalesce((
        select hv.liked from highlight_story_views hv
        where hv.highlight_id=hs.highlight_id and hv.story_id=hs.story_id and hv.user_id=${v}
      ),false) as liked,
      (select count(*) from highlight_story_views hv
        where hv.highlight_id=hs.highlight_id and hv.story_id=hs.story_id)::int as "viewCount"
    from highlights h
    join highlight_stories hs on hs.highlight_id=h.id
    join users u on u.id=h.user_id
    where h.id=${Number(c.params.id)} and ${visible(v)}
    order by hs.story_created_at asc, hs.story_id asc
  `);
  return { groups: group(rows, v) };
});

route("POST", "/highlights/:id/stories/:storyId/view", async (c) => {
  const highlightId = Number(c.params.id);
  const storyId = Number(c.params.storyId);
  const owner = await q1<{ userId: number }>(sql`
    select h.user_id as "userId"
    from highlights h join users u on u.id=h.user_id
    where h.id=${highlightId} and ${visible(c.me.id)}
      and exists(select 1 from highlight_stories hs where hs.highlight_id=h.id and hs.story_id=${storyId})
  `);
  if (!owner) throw new HttpError(404, "Highlight not found.");
  if (owner.userId !== c.me.id) {
    await db.insert(highlightStoryViews).values({ highlightId, storyId, userId: c.me.id })
      .onConflictDoNothing();
    // A highlight keeps a snapshot of an old vibe: seeing it also marks that vibe as seen.
    await db.execute(sql`
      insert into story_views (story_id, user_id)
      select s.id, ${c.me.id} from stories s where s.id=${storyId} and s.user_id<>${c.me.id}
      on conflict do nothing
    `);
  }
  return { ok: true };
});

route("POST", "/highlights/:id/stories/:storyId/like", async (c) => {
  const highlightId = Number(c.params.id);
  const storyId = Number(c.params.storyId);
  const on = c.body.on !== false;
  const owner = await q1<{ userId: number }>(sql`
    select h.user_id as "userId"
    from highlights h join users u on u.id=h.user_id
    where h.id=${highlightId} and ${visible(c.me.id)}
      and exists(select 1 from highlight_stories hs where hs.highlight_id=h.id and hs.story_id=${storyId})
  `);
  if (!owner) throw new HttpError(404, "Highlight not found.");
  await db.insert(highlightStoryViews).values({ highlightId, storyId, userId: c.me.id, liked: on })
    .onConflictDoUpdate({
      target: [highlightStoryViews.highlightId, highlightStoryViews.storyId, highlightStoryViews.userId],
      set: { liked: on, createdAt: new Date() },
    });
  if (on && owner.userId !== c.me.id) await notify(owner.userId, c.me.id, "story_like");
  return { liked: on };
});

route("GET", "/highlights/:id/stories/:storyId/viewers", async (c) => {
  const highlightId = Number(c.params.id);
  const storyId = Number(c.params.storyId);
  const owner = await q1(sql`select 1 from highlights where id=${highlightId} and user_id=${c.me.id}`);
  if (!owner) throw new HttpError(403, "Only the highlight owner can view this.");
  const items = await q(sql`
    select ${userRow(c.me.id)}, hv.liked
    from highlight_story_views hv
    join users u on u.id=hv.user_id
    where hv.highlight_id=${highlightId} and hv.story_id=${storyId}
    order by hv.created_at desc
  `);
  return { items };
});

route("POST", "/highlights/:id/report", async (c) => {
  const highlightId = Number(c.params.id);
  const owner = await q1<{ userId: number }>(sql`
    select h.user_id as "userId" from highlights h join users u on u.id=h.user_id
    where h.id=${highlightId} and ${visible(c.me.id)}
  `);
  if (!owner || owner.userId === c.me.id) throw new HttpError(404, "Highlight not found.");
  const existing = await q1(sql`select 1 from reports where reporter_id=${c.me.id} and target_type='highlight' and target_id=${highlightId}`);
  if (!existing) await db.insert(reports).values({ reporterId: c.me.id, targetType: "highlight", targetId: highlightId, reason: String(c.body.reason || "highlight").slice(0, 200) });
  return { ok: true };
});

route("DELETE", "/highlights/:id", async (c) => {
  await db.delete(highlights).where(and(eq(highlights.id, Number(c.params.id)), eq(highlights.userId, c.me.id)));
  return { ok: true };
});

/* ---------------- Notes (24-hour follower notes) ---------------- */
route("GET", "/notes", async (c) => {
  const v = c.me.id;
  const items = await q(sql`
    select n.id, n.user_id as "userId", u.username, u.name,
      u.avatar_url as "avatarUrl", u.is_verified as verified,
      n.text, n.created_at as "createdAt", n.expires_at as "expiresAt",
      (n.user_id=${v}) as "isMe"
    from notes n
    join users u on u.id=n.user_id
    where n.expires_at>now()
      and (
        n.user_id=${v}
        or exists (
          select 1 from follows f
          where f.follower_id=${v} and f.following_id=n.user_id and f.status='accepted'
        )
      )
      and not exists (
        select 1 from blocks b
        where (b.blocker_id=${v} and b.blocked_id=n.user_id)
           or (b.blocker_id=n.user_id and b.blocked_id=${v})
      )
    order by (n.user_id=${v}) desc, n.created_at desc
    limit 32
  `);
  return { items };
});

route("POST", "/notes", async (c) => {
  const text = String(c.body.text ?? "").trim();
  if (!text || text.length > 60) throw new HttpError(400, "A note must contain 1–60 characters.");
  const note = await w1(sql`
    insert into notes (user_id, text, created_at, expires_at)
    values (${c.me.id}, ${text}, now(), now() + interval '24 hours')
    on conflict (user_id) do update
      set text=excluded.text, created_at=now(), expires_at=now() + interval '24 hours'
    returning id, user_id as "userId", text, created_at as "createdAt", expires_at as "expiresAt"
  `);
  return { note };
});

route("DELETE", "/notes", async (c) => {
  await db.execute(sql`delete from notes where user_id=${c.me.id}`);
  return { ok: true };
});

/* ---------------- chats (gupshup) ---------------- */
const typing: Map<number, number> = ((globalThis as any).__gsTyping ??= new Map());

async function member(chatId: number, v: number) {
  const c = await q1(sql`select id, case when user_a=${v} then user_b else user_a end as other from conversations where id=${chatId} and (user_a=${v} or user_b=${v})`);
  if (!c) throw new HttpError(404, "Conversation not found");
  return c as { id: number; other: number };
}

const inList = (ids: number[]) => sql.join(ids.map((id) => sql`${id}`), sql`, `);


route("GET", "/chats", async (c) => {
  const v = c.me.id;
  const items = await q(sql`
    select c.id, u.id as "userId", u.username, u.name, u.avatar_url as "avatarUrl", u.is_verified as verified,
      lm.body, lm.kind, lm.sender_id as "lastSender", coalesce(lm.created_at, c.created_at) as "lastAt",
      (select count(*) from messages m where m.conversation_id=c.id and m.sender_id<>${v} and m.read_at is null)::int as unread,
      ${relOf(v, sql`u.id`)} as rel,
      exists(select 1 from follows f where f.follower_id=u.id and f.following_id=${v} and f.status='accepted') as "theyFollow",
      exists(select 1 from stories s where s.user_id=u.id and s.expires_at>now() and ${storyAudienceOk(v)}) as "hasStory",
      coalesce(ci.folder,'all') as folder,
      coalesce(ci.request_status,'accepted') as "requestStatus"
    from conversations c
    join users u on u.id = case when c.user_a=${v} then c.user_b else c.user_a end
    left join conversation_inbox ci on ci.conversation_id=c.id and ci.user_id=${v}
    left join lateral (select m.* from messages m where m.conversation_id=c.id order by m.id desc limit 1) lm on true
    where (c.user_a=${v} or c.user_b=${v})
      and exists(select 1 from messages cm where cm.conversation_id=c.id)
      and not exists(select 1 from blocks b where (b.blocker_id=${v} and b.blocked_id=u.id) or (b.blocker_id=u.id and b.blocked_id=${v}))
    order by coalesce(lm.created_at, c.created_at) desc`);
  const groupItems = await q(sql`
    select -g.id as id, -g.id as "userId", 'group'::text as username,
      coalesce(nullif(g.title,''),'New group') as name, g.avatar_url as "avatarUrl", false as verified,
      lm.body, lm.kind, lm.sender_id as "lastSender", coalesce(lm.created_at,g.created_at) as "lastAt",
      (select count(*) from group_messages m
        where m.group_id=g.id and m.sender_id<>${v}
          and not exists(select 1 from group_message_reads r where r.message_id=m.id and r.user_id=${v}))::int as unread,
      false as "hasStory", 'none'::text as rel, false as "theyFollow", true as "isGroup",
      (select count(*) from group_members gm2 where gm2.group_id=g.id)::int as "memberCount"
    from group_members gm join group_conversations g on g.id=gm.group_id
    left join lateral (select m.* from group_messages m where m.group_id=g.id order by m.id desc limit 1) lm on true
    where gm.user_id=${v}
    order by coalesce(lm.created_at,g.created_at) desc
  `);
  return { items: [...items, ...groupItems].sort((a,b) => new Date(b.lastAt).getTime() - new Date(a.lastAt).getTime()) };
});

route("POST", "/chats", async (c) => {
  const v = c.me.id;
  let other = Number(c.body.userId || 0);
  if (!other && c.body.username) other = (await q1(sql`select id from users where username=${String(c.body.username).toLowerCase()}`))?.id ?? 0;
  if (!other || other === v) throw new HttpError(400, "You can't message this user");
  if (await q1(sql`select 1 from blocks b where (b.blocker_id=${v} and b.blocked_id=${other}) or (b.blocker_id=${other} and b.blocked_id=${v})`))
    throw new HttpError(403, "You can't send this message");
  const [a, b] = v < other ? [v, other] : [other, v];
  const inserted = await w1<{ id: number }>(sql`insert into conversations (user_a, user_b) values (${a}, ${b}) on conflict do nothing returning id`);
  const conv = inserted ?? await q1<{ id: number }>(sql`select id from conversations where user_a=${a} and user_b=${b}`);
  if (!conv) throw new HttpError(500, "Couldn't open this conversation.");
  if (inserted) await db.execute(sql`insert into conversation_inbox (conversation_id,user_id,folder,request_status)
    values (${conv.id},${v},'all','none'),(${conv.id},${other},'all','none')
    on conflict (conversation_id,user_id) do nothing`);
  return { id: conv.id };
});

route("PATCH", "/chats/:id/folder", async (c) => {
  const chatId = Number(c.params.id);
  await member(chatId, c.me.id);
  const folder = c.body.folder === "general" ? "general" : c.body.folder === "all" ? "all" : "";
  if (!folder) throw new HttpError(400, "Choose All or General.");
  const current = await q1<{ requestStatus: string }>(sql`select request_status as "requestStatus" from conversation_inbox where conversation_id=${chatId} and user_id=${c.me.id}`);
  if (current?.requestStatus === "pending" || current?.requestStatus === "declined") throw new HttpError(409, "Accept this message request before moving the chat.");
  await db.execute(sql`insert into conversation_inbox (conversation_id,user_id,folder,request_status)
    values (${chatId},${c.me.id},${folder},'accepted')
    on conflict (conversation_id,user_id) do update set folder=excluded.folder,updated_at=now()`);
  return { ok: true, folder };
});

route("POST", "/chats/:id/request/:action", async (c) => {
  const chatId = Number(c.params.id);
  const { other } = await member(chatId, c.me.id);
  const current = await q1<{ requestStatus: string }>(sql`select request_status as "requestStatus" from conversation_inbox where conversation_id=${chatId} and user_id=${c.me.id}`);
  if (current?.requestStatus !== "pending") throw new HttpError(409, "This message request is no longer pending.");
  if (c.params.action === "accept") {
    await db.execute(sql`update conversation_inbox set request_status='accepted',
      folder=case when user_id=${c.me.id} then 'all' else folder end,updated_at=now()
      where conversation_id=${chatId} and user_id in (${inList([c.me.id, other])})`);
    return { ok: true, requestStatus: "accepted" };
  }
  if (c.params.action === "decline") {
    await db.execute(sql`update conversation_inbox set request_status='declined',updated_at=now()
      where conversation_id=${chatId} and user_id in (${inList([c.me.id, other])})`);
    return { ok: true, requestStatus: "declined" };
  }
  throw new HttpError(400, "Unknown request action.");
});

route("GET", "/chats/:id/messages", async (c) => {
  const v = c.me.id;
  const chatId = Number(c.params.id);
  const chat = await member(chatId, v);
  const hasAfter = c.query.has("after");
  const rawAfter = Number(c.query.get("after") || 0);
  const afterId = Number.isSafeInteger(rawAfter) && rawAfter >= 0 ? rawAfter : 0;

  // Mark only newly delivered incoming messages as read during incremental polls.
  await db.execute(sql`
    update messages set read_at=now()
    where conversation_id=${chatId}
      and sender_id<>${v}
      and read_at is null
      ${hasAfter ? sql`and id>${afterId}` : sql` `}
  `);

  const columns = sql`
    m.id, m.sender_id as "senderId", m.kind, m.body, m.media_url as "mediaUrl",
    m.post_id as "postId", m.read_at as "readAt", m.created_at as "createdAt",
    (select json_agg(json_build_object('emoji',r.emoji,'userId',r.user_id))
      from message_reactions r where r.message_id=m.id) as reactions,
    (select json_build_object('id',p.id,'username',pu.username,'url',pm.url,'type',pm.type,'kind',p.kind,'caption',left(p.caption,80),'aspect',p.metadata->>'aspect')
      from posts p join users pu on pu.id=p.user_id
      left join post_media pm on pm.post_id=p.id and pm.position=0
      where p.id=m.post_id) as post
  `;

  const rows = hasAfter
    ? await q(sql`
        select ${columns}
        from messages m
        where m.conversation_id=${chatId} and m.id>${afterId}
        order by m.id asc
        limit 60
      `)
    : await q(sql`
        select * from (
          select ${columns}
          from messages m
          where m.conversation_id=${chatId}
          order by m.id desc
          limit 120
        ) recent
        order by id asc
      `);

  const other = hasAfter
    ? undefined
    : await q1(sql`
        select ${userRow(v)},
          exists(select 1 from stories s where s.user_id=u.id and s.expires_at>now() and ${storyAudienceOk(v)}) as "hasStory"
        from users u where u.id=${chat.other}
      `);
  const readReceipts = hasAfter
    ? await q(sql`
        select id, read_at as "readAt"
        from messages
        where conversation_id=${chatId} and sender_id=${v} and read_at is not null
        order by id desc limit 20
      `)
    : [];

  return {
    messages: rows,
    ...(other ? { other } : {}),
    ...(hasAfter ? { readReceipts } : {}),
    typing: (typing.get(chatId) ?? 0) > Date.now(),
  };
});

const BOT = {
  text: ["Haha, well said!", "Oh wow, tell me more. What's happening?", "Great idea. Let's do it.", "Okay, okay. What happened next?", "Absolutely. Done.", "That was hilarious", "Shall we catch up over coffee?", "Seriously? I was just thinking the same thing"],
  image: ["What a great photo!", "This belongs on a wallpaper"],
  post: ["Love this post. Thanks for sharing!", "Haha, this one could go viral"],
};

route("POST", "/chats/:id/messages", async (c) => {
  const v = c.me.id;
  const chatId = Number(c.params.id);
  const m = await member(chatId, v);
  const inboxRows = await q<{ userId: number; requestStatus: string }>(sql`select user_id as "userId",request_status as "requestStatus"
    from conversation_inbox where conversation_id=${chatId} and user_id in (${inList([v, m.other])})`);
  const ownRequest = inboxRows.find((row) => row.userId === v)?.requestStatus ?? "accepted";
  const otherRequest = inboxRows.find((row) => row.userId === m.other)?.requestStatus ?? "accepted";
  if (ownRequest === "pending") throw new HttpError(403, "Accept this message request before replying.");
  if (ownRequest === "declined" || otherRequest === "declined") throw new HttpError(403, "This message request was declined.");
  if (await q1(sql`select 1 from blocks b where (b.blocker_id=${v} and b.blocked_id=${m.other}) or (b.blocker_id=${m.other} and b.blocked_id=${v})`))
    throw new HttpError(403, "You can't send this message");
  const kind = ["text", "image", "video", "post", "story", "audio"].includes(c.body.kind) ? c.body.kind : "text";
  let body = String(c.body.body || "").trim().slice(0, 2000);
  const rawMedia = c.body.mediaUrl ? String(c.body.mediaUrl) : null;
  const mediaUrl = rawMedia && (rawMedia.startsWith("/api/media/") || rawMedia.startsWith("https://")) ? rawMedia : null;
  const postId = c.body.postId ? Number(c.body.postId) : null;
  if (kind === "text" && !body) throw new HttpError(400, "Please enter a message");
  if ((kind === "image" || kind === "video") && !mediaUrl?.startsWith("/api/media/")) throw new HttpError(400, "Media is required");
  if (kind === "post" && (!postId || !(await canViewPost(v, postId)))) throw new HttpError(400, "This post can't be shared");
  if (kind === "story") {
    const prefs = await userSettings(m.other);
    if (prefs.allowStoryReplies === false) throw new HttpError(403, "This account doesn't accept story replies.");
  }
  if (kind === "post") {
    const owner = await q1<{ u: number }>(sql`select user_id as u from posts where id=${postId}`);
    if (owner && owner.u !== v) {
      const prefs = await userSettings(owner.u);
      if (prefs.allowSharing === false) throw new HttpError(403, "This post can't be shared.");
    }
  }
  if (kind === "audio") {
    let audio: { key?: unknown; title?: unknown };
    try { audio = JSON.parse(body) as { key?: unknown; title?: unknown }; }
    catch { throw new HttpError(400, "Invalid audio share."); }
    const key = typeof audio.key === "string" ? audio.key.trim().slice(0, 160) : "";
    const title = typeof audio.title === "string" ? audio.title.trim().slice(0, 160) : "";
    if (!key || !title) throw new HttpError(400, "Invalid audio share.");
    const original = key.startsWith("original:");
    const ownerKey = original ? key.slice("original:".length).toLowerCase().slice(0, 24) : "";
    const sourceId = original && /^\d+$/.test(ownerKey) ? Number(ownerKey) : 0;
    const audioWhere = original
      ? sourceId > 0
        ? sql`p.kind='reel' and (p.id=${sourceId} or p.metadata->>'audioSourcePostId'=${String(sourceId)})`
        : sql`p.kind='reel' and coalesce(nullif(trim(p.metadata->>'audioLabel'),''),'')='' and lower(u.username)=${ownerKey}`
      : sql`p.kind='reel' and p.metadata->>'audioLabel'=${key}`;
    const source = await q1<{ userId: number }>(sql`
      select p.user_id as "userId" from posts p join users u on u.id=p.user_id
      where ${audioWhere} and ${visible(v)}
        and (coalesce(p.metadata->>'audience','everyone') <> 'followers'
          or p.user_id=${v}
          or exists(select 1 from follows af where af.follower_id=${v} and af.following_id=p.user_id and af.status='accepted'))
      order by ${sourceId > 0 ? sql`(p.id=${sourceId}) desc,` : sql``} p.id desc
      limit 1
    `);
    if (!source) throw new HttpError(400, "This audio can't be shared.");
    if (source.userId !== v) {
      const prefs = await userSettings(source.userId);
      if (prefs.allowSharing === false) throw new HttpError(403, "This audio can't be shared.");
    }
    body = JSON.stringify({ key, title });
  }
  const [row] = await db.insert(messages).values({ conversationId: chatId, senderId: v, kind, body, mediaUrl, postId }).returning();
  if (ownRequest === "none" && otherRequest === "none") {
    await db.execute(sql`update conversation_inbox set request_status='pending',updated_at=now()
      where conversation_id=${chatId} and user_id=${m.other} and request_status='none'`);
  }
  await sendPushToUser(m.other, {
    title: c.me.name || c.me.username,
    body: kind === "text" ? body : kind === "image" ? "Sent you a photo." : kind === "video" ? "Sent you a video." : kind === "post" ? "Shared a post with you." : kind === "story" ? "Replied to your story." : "Shared something with you.",
    url: "/messages",
  });
  // demo accounts reply on their own so the chat feels alive
  const o = await q1(sql`select is_demo as d from users where id=${m.other}`);
  if (o?.d) {
    const pool = kind === "image" ? BOT.image : kind === "post" ? BOT.post : BOT.text;
    const reply = pool[Math.floor(Math.random() * pool.length)];
    const delay = 2200 + Math.random() * 2200;
    typing.set(chatId, Date.now() + delay + 300);
    setTimeout(async () => {
      try {
        await db.insert(messages).values({ conversationId: chatId, senderId: m.other, kind: "text", body: reply });
      } catch {}
    }, delay);
  }
  return { message: row };
});

route("DELETE", "/messages/:id", async (c) => {
  await db.delete(messages).where(and(eq(messages.id, Number(c.params.id)), eq(messages.senderId, c.me.id)));
  return { ok: true };
});

route("POST", "/messages/:id/react", async (c) => {
  const id = Number(c.params.id);
  const msg = await q1(sql`select m.id from messages m join conversations cv on cv.id=m.conversation_id where m.id=${id} and (cv.user_a=${c.me.id} or cv.user_b=${c.me.id})`);
  if (!msg) throw new HttpError(404, "Message not found");
  // Instagram-style quick reactions: any of the supported emoji (plus legacy "heart").
  const allowed = new Set(["heart", "❤️", "😂", "😮", "😢", "🔥", "👍", "👎", "🥰", "🙏", "💯"]);
  const requested = typeof c.body.emoji === "string" ? c.body.emoji : null;
  const reaction = requested && allowed.has(requested) ? requested : null;
  if (!reaction) await db.delete(messageReactions).where(and(eq(messageReactions.messageId, id), eq(messageReactions.userId, c.me.id)));
  else
    await db.execute(sql`insert into message_reactions (message_id, user_id, emoji) values (${id}, ${c.me.id}, ${reaction}) on conflict (message_id, user_id) do update set emoji=excluded.emoji`);
  return { ok: true };
});


/* ---------------- WebRTC voice/video calls ---------------- */
// Ringing calls expire after 60s. Pruning is only cleanup: reads already ignore
// expired ringing rows, so we can do it occasionally instead of on every poll.
let callsPrunedAt = 0;
let callsPruneRunning = false;
async function pruneStaleCalls(column: "conversation_id" | "callee_id", id: number) {
  if (callsPruneRunning || Date.now() - callsPrunedAt < 12000) return;
  callsPruneRunning = true;
  try {
    if (column === "callee_id") {
      await db.execute(sql`
        update call_sessions set status='missed', ended_at=now()
        where callee_id=${id} and status='ringing' and created_at < now() - interval '60 seconds'
      `);
    } else {
      await db.execute(sql`
        update call_sessions set status='missed', ended_at=now()
        where conversation_id=${id} and status='ringing' and created_at < now() - interval '60 seconds'
      `);
    }
    callsPrunedAt = Date.now();
  } finally {
    callsPruneRunning = false;
  }
}

route("POST", "/chats/:id/calls", async (c) => {
  const chatId = Number(c.params.id);
  const chat = await member(chatId, c.me.id);
  await db.execute(sql`
    update call_sessions set status='missed', ended_at=now()
    where conversation_id=${chatId} and status='ringing' and created_at < now() - interval '60 seconds'
  `);
  const active = await q1(sql`
    select id from call_sessions
    where conversation_id=${chatId} and status in ('ringing','active')
      and created_at > now() - interval '10 minutes'
    order by id desc limit 1
  `);
  if (active) throw new HttpError(409, "A call is already in progress.");
  const mode = c.body.mode === "video" ? "video" : "audio";
  const call = await w1(sql`
    insert into call_sessions (conversation_id, caller_id, callee_id, mode, status)
    values (${chatId}, ${c.me.id}, ${chat.other}, ${mode}, 'ringing')
    returning id, caller_id as "callerId", callee_id as "calleeId", mode, status
  `);
  await sendPushToUser(chat.other, {
    title: c.me.name || c.me.username,
    body: mode === "video" ? "Incoming video call." : "Incoming voice call.",
    url: "/messages",
  });
  return { call };
});

route("GET", "/chats/:id/calls/active", async (c) => {
  const chatId = Number(c.params.id);
  await member(chatId, c.me.id);
  await pruneStaleCalls("conversation_id", chatId);
  const call = await q1(sql`
    select id, caller_id as "callerId", callee_id as "calleeId", mode, status
    from call_sessions
    where conversation_id=${chatId} and status in ('ringing','active')
      and (status='active' or created_at > now() - interval '60 seconds')
    order by id desc limit 1
  `);
  return { call: call ?? null };
});


route("GET", "/calls/incoming", async (c) => {
  await pruneStaleCalls("callee_id", c.me.id);
  const items = await q(sql`
    select cs.id, cs.mode, cs.status, cs.conversation_id as "conversationId",
      u.id as "userId", u.username, u.name, u.avatar_url as "avatarUrl"
    from call_sessions cs
    join users u on u.id=cs.caller_id
    where cs.callee_id=${c.me.id} and cs.status='ringing'
      and cs.created_at > now() - interval '60 seconds'
    order by cs.id desc limit 5
  `);
  return { items };
});

route("GET", "/calls/:id/signals", async (c) => {
  const callId = Number(c.params.id);
  const call = await q1(sql`select id, caller_id as "callerId", callee_id as "calleeId", status from call_sessions where id=${callId}`);
  if (!call || (call.callerId !== c.me.id && call.calleeId !== c.me.id)) throw new HttpError(404, "Call not found");
  const rawAfter = Number(c.query.get("after") || 0);
  const after = Number.isSafeInteger(rawAfter) && rawAfter >= 0 ? rawAfter : 0;
  const signals = await q(sql`
    select id, sender_id as "senderId", kind, payload
    from call_signals where call_id=${callId} and id > ${after}
    order by id asc limit 100
  `);
  return { status: call.status, signals };
});

route("POST", "/calls/:id/signals", async (c) => {
  const callId = Number(c.params.id);
  const call = await q1(sql`select id, caller_id as "callerId", callee_id as "calleeId", status from call_sessions where id=${callId}`);
  if (!call || (call.callerId !== c.me.id && call.calleeId !== c.me.id)) throw new HttpError(404, "Call not found");
  if (!["ringing","active"].includes(call.status)) throw new HttpError(409, "This call has ended.");
  const kind = ["offer","answer","ice"].includes(c.body.kind) ? c.body.kind : "";
  if (!kind) throw new HttpError(400, "Invalid call signal.");
  const payload = JSON.stringify(c.body.payload ?? {});
  if (payload.length > 50000) throw new HttpError(413, "Call signal is too large.");
  await db.execute(sql`
    insert into call_signals (call_id, sender_id, kind, payload)
    values (${callId}, ${c.me.id}, ${kind}, ${payload}::jsonb)
  `);
  return { ok: true };
});

route("PATCH", "/calls/:id/status", async (c) => {
  const callId = Number(c.params.id);
  const call = await q1(sql`select id, caller_id as "callerId", callee_id as "calleeId", status from call_sessions where id=${callId}`);
  if (!call || (call.callerId !== c.me.id && call.calleeId !== c.me.id)) throw new HttpError(404, "Call not found");
  const next = ["active","rejected","ended"].includes(c.body.status) ? c.body.status : "";
  if (!next) throw new HttpError(400, "Invalid call status.");
  if ((next === "active" || next === "rejected") && call.calleeId !== c.me.id) throw new HttpError(403, "Only the receiver can answer or decline.");
  if (call.status === "ended" || call.status === "rejected" || call.status === "missed") return { status: call.status };
  await db.execute(sql`
    update call_sessions
    set status=${next},
        answered_at=case when ${next}='active' then now() else answered_at end,
        ended_at=case when ${next} in ('rejected','ended') then now() else ended_at end
    where id=${callId}
  `);
  return { status: next };
});


/* ---------------- multi-member group chats ---------------- */
async function groupMember(groupId: number, userId: number) {
  const member = await q1<{ role: string }>(sql`
    select role from group_members where group_id=${groupId} and user_id=${userId}
  `);
  if (!member) throw new HttpError(404, "Group not found.");
  return member;
}

route("POST", "/groups", async (c) => {
  const title = String(c.body.title || "").trim().slice(0, 60);
  const requested = Array.isArray(c.body.userIds) ? c.body.userIds : [];
  const ids = [...new Set(requested.map((id: unknown) => Number(id)).filter((id: number) => Number.isSafeInteger(id) && id > 0 && id !== c.me.id))];
  if (ids.length < 1) throw new HttpError(400, "Choose at least one person for the group.");
  if (ids.length > 31) throw new HttpError(400, "Groups can have up to 32 members, including you.");
  const users = await q<{ id: number }>(sql`select id from users where id in (${inList(ids)})`);
  if (users.length !== ids.length) throw new HttpError(400, "One or more selected accounts are unavailable.");
  const blocked = await q1(sql`
    select 1 from blocks where
      (blocker_id=${c.me.id} and blocked_id in (${inList(ids)}))
      or (blocked_id=${c.me.id} and blocker_id in (${inList(ids)}))
    limit 1
  `);
  if (blocked) throw new HttpError(403, "A blocked account can't be added to this group.");
  const group = await w1<{ id: number }>(sql`
    insert into group_conversations (title, created_by)
    values (${title || "New group"},${c.me.id}) returning id
  `);
  if (!group) throw new HttpError(500, "Couldn't create the group.");
  await db.execute(sql`insert into group_members (group_id,user_id,role) values (${group.id},${c.me.id},'admin')`);
  for (const id of ids) {
    await db.execute(sql`insert into group_members (group_id,user_id,role) values (${group.id},${id},'member') on conflict do nothing`);
  }
  return { id: -group.id, groupId: group.id };
});

route("GET", "/groups/:id", async (c) => {
  const id = Number(c.params.id);
  const mine = await groupMember(id, c.me.id);
  const group = await q1(sql`
    select g.id, g.title, g.avatar_url as "avatarUrl", g.created_by as "createdBy",
      g.created_at as "createdAt",
      (select count(*) from group_members gm where gm.group_id=g.id)::int as "memberCount",
      ${mine.role === "admin"} as "isAdmin"
    from group_conversations g where g.id=${id}
  `);
  const members = await q(sql`
    select u.id,u.username,u.name,u.avatar_url as "avatarUrl",u.is_verified as verified,
      gm.role,gm.joined_at as "joinedAt"
    from group_members gm join users u on u.id=gm.user_id
    where gm.group_id=${id}
    order by case when gm.role='admin' then 0 else 1 end,gm.joined_at asc
  `);
  return { group, members };
});

route("PATCH", "/groups/:id", async (c) => {
  const id = Number(c.params.id);
  const mine = await groupMember(id, c.me.id);
  if (mine.role !== "admin") throw new HttpError(403, "Only group admins can edit group details.");
  const title = String(c.body.title || "").trim().slice(0, 60);
  if (!title) throw new HttpError(400, "Group name can't be empty.");
  await db.execute(sql`update group_conversations set title=${title},updated_at=now() where id=${id}`);
  return { ok: true, title };
});

route("POST", "/groups/:id/members", async (c) => {
  const id = Number(c.params.id);
  const mine = await groupMember(id, c.me.id);
  if (mine.role !== "admin") throw new HttpError(403, "Only group admins can add members.");
  const requested = Array.isArray(c.body.userIds) ? c.body.userIds : [];
  const ids = [...new Set(requested.map((value: unknown) => Number(value)).filter((value: number) => Number.isSafeInteger(value) && value > 0 && value !== c.me.id))].slice(0, 20);
  if (!ids.length) throw new HttpError(400, "Choose people to add.");
  const users = await q<{ id: number }>(sql`select id from users where id in (${inList(ids)})`);
  if (users.length !== ids.length) throw new HttpError(400, "One or more selected accounts are unavailable.");
  const existing = await q<{ userId: number }>(sql`
    select user_id as "userId" from group_members where group_id=${id} and user_id in (${inList(ids)})
  `);
  const existingIds = new Set(existing.map((row) => row.userId));
  const additions = ids.filter((userId: number) => !existingIds.has(userId));
  if (!additions.length) return { ok: true };
  const total = await q1<{ n: number }>(sql`select count(*)::int as n from group_members where group_id=${id}`);
  if ((total?.n ?? 0) + additions.length > 32) throw new HttpError(400, "Groups can have up to 32 members.");
  const blocked = await q1(sql`
    select 1 from blocks where
      (blocker_id=${c.me.id} and blocked_id in (${inList(additions)}))
      or (blocked_id=${c.me.id} and blocker_id in (${inList(additions)}))
    limit 1
  `);
  if (blocked) throw new HttpError(403, "A blocked account can't be added.");
  for (const userId of additions) {
    await db.execute(sql`insert into group_members (group_id,user_id,role) values (${id},${userId},'member') on conflict do nothing`);
  }
  await db.execute(sql`update group_conversations set updated_at=now() where id=${id}`);
  return { ok: true };
});

route("DELETE", "/groups/:id/members/:userId", async (c) => {
  const id = Number(c.params.id);
  const userId = Number(c.params.userId);
  const mine = await groupMember(id, c.me.id);
  const target = await groupMember(id, userId);
  if (userId !== c.me.id && mine.role !== "admin") throw new HttpError(403, "Only group admins can remove another member.");
  if (userId === c.me.id && target.role === "admin") {
    const nextAdmin = await q1<{ userId: number }>(sql`
      select user_id as "userId" from group_members
      where group_id=${id} and user_id<>${userId} order by joined_at asc limit 1
    `);
    if (nextAdmin) await db.execute(sql`update group_members set role='admin' where group_id=${id} and user_id=${nextAdmin.userId}`);
  }
  await db.execute(sql`delete from group_members where group_id=${id} and user_id=${userId}`);
  const remaining = await q1<{ n: number }>(sql`select count(*)::int as n from group_members where group_id=${id}`);
  if (!remaining?.n) await db.execute(sql`delete from group_conversations where id=${id}`);
  return { ok: true };
});

route("GET", "/groups/:id/messages", async (c) => {
  const id = Number(c.params.id);
  await groupMember(id, c.me.id);
  const rawAfter = Number(c.query.get("after") || 0);
  const after = Number.isSafeInteger(rawAfter) && rawAfter >= 0 ? rawAfter : 0;
  if (!c.query.has("after")) {
    await db.execute(sql`
      insert into group_message_reads (message_id,user_id)
      select id,${c.me.id} from group_messages where group_id=${id} and sender_id<>${c.me.id}
      on conflict (message_id,user_id) do update set read_at=now()
    `);
  } else {
    await db.execute(sql`
      insert into group_message_reads (message_id,user_id)
      select id,${c.me.id} from group_messages where group_id=${id} and sender_id<>${c.me.id} and id>${after}
      on conflict (message_id,user_id) do update set read_at=now()
    `);
  }
  const messages = c.query.has("after")
    ? await q(sql`
        select m.id,m.sender_id as "senderId",u.name as "senderName",u.username as "senderUsername",
          u.avatar_url as "senderAvatarUrl",m.kind,m.body,m.media_url as "mediaUrl",m.post_id as "postId",
          m.created_at as "createdAt",
          (select json_agg(json_build_object('emoji',r.emoji,'userId',r.user_id)) from group_message_reactions r where r.message_id=m.id) as reactions,
          null as "readAt",
          (select json_build_object('id',p.id,'username',pu.username,'url',pm.url,'type',pm.type,'kind',p.kind,'caption',left(p.caption,80),'aspect',p.metadata->>'aspect')
            from posts p join users pu on pu.id=p.user_id
            left join post_media pm on pm.post_id=p.id and pm.position=0 where p.id=m.post_id) as post
        from group_messages m join users u on u.id=m.sender_id
        where m.group_id=${id} and m.id>${after} order by m.id asc limit 60
      `)
    : await q(sql`
        select * from (
          select m.id,m.sender_id as "senderId",u.name as "senderName",u.username as "senderUsername",
            u.avatar_url as "senderAvatarUrl",m.kind,m.body,m.media_url as "mediaUrl",m.post_id as "postId",
            m.created_at as "createdAt",
            (select json_agg(json_build_object('emoji',r.emoji,'userId',r.user_id)) from group_message_reactions r where r.message_id=m.id) as reactions,
            null as "readAt",
            (select json_build_object('id',p.id,'username',pu.username,'url',pm.url,'type',pm.type,'kind',p.kind,'caption',left(p.caption,80),'aspect',p.metadata->>'aspect')
              from posts p join users pu on pu.id=p.user_id
              left join post_media pm on pm.post_id=p.id and pm.position=0 where p.id=m.post_id) as post
          from group_messages m join users u on u.id=m.sender_id
          where m.group_id=${id} order by m.id desc limit 120
        ) recent order by id asc
      `);
  const group = await q1(sql`
    select g.id,g.title,(select count(*) from group_members gm where gm.group_id=g.id)::int as "memberCount"
    from group_conversations g where g.id=${id}
  `);
  return { messages, group, typing: false };
});

route("POST", "/groups/:id/messages", async (c) => {
  const id = Number(c.params.id);
  await groupMember(id, c.me.id);
  const kind = ["text","image","video","post"].includes(c.body.kind) ? c.body.kind : "text";
  const body = String(c.body.body || "").trim().slice(0,2000);
  const rawMedia = c.body.mediaUrl ? String(c.body.mediaUrl) : null;
  const mediaUrl = rawMedia && rawMedia.startsWith("/api/media/") ? rawMedia : null;
  const postId = kind === "post" ? Number(c.body.postId) : null;
  if (kind === "text" && !body) throw new HttpError(400,"Please enter a message");
  if ((kind === "image" || kind === "video") && !mediaUrl) throw new HttpError(400,"Media upload is required.");
  if (kind === "post" && (!Number.isSafeInteger(postId) || !postId || !(await canViewPost(c.me.id, postId)))) {
    throw new HttpError(400,"This post can't be shared.");
  }
  if (kind === "post" && postId) {
    const owner = await q1<{ userId: number }>(sql`select user_id as "userId" from posts where id=${postId}`);
    if (owner && owner.userId !== c.me.id) {
      const prefs = await userSettings(owner.userId);
      if (prefs.allowSharing === false) throw new HttpError(403,"This post can't be shared.");
    }
  }
  const message = await w1(sql`
    insert into group_messages (group_id,sender_id,kind,body,media_url,post_id)
    values (${id},${c.me.id},${kind},${body},${mediaUrl},${postId})
    returning id,sender_id as "senderId",kind,body,media_url as "mediaUrl",post_id as "postId",created_at as "createdAt"
  `);
  await db.execute(sql`update group_conversations set updated_at=now() where id=${id}`);
  const recipients = await q<{ userId: number }>(sql`
    select user_id as "userId" from group_members where group_id=${id} and user_id<>${c.me.id}
  `);
  const pushBody = kind === "text" ? body : kind === "image" ? "Sent a photo." : kind === "video" ? "Sent a video." : "Shared a post.";
  await Promise.all(recipients.map((recipient) => sendPushToUser(recipient.userId, {
    title: c.me.name || c.me.username,
    body: pushBody,
    url: "/messages",
  })));
  const sharedPost = postId ? await q1(sql`
    select json_build_object('id',p.id,'username',u.username,'url',pm.url,'type',pm.type,'kind',p.kind,'caption',left(p.caption,80),'aspect',p.metadata->>'aspect') as post
    from posts p join users u on u.id=p.user_id
    left join post_media pm on pm.post_id=p.id and pm.position=0 where p.id=${postId}
  `) : null;
  return { message: { ...message, senderName: c.me.name, senderUsername: c.me.username, senderAvatarUrl: c.me.avatarUrl, readAt: null, reactions: [], post: sharedPost?.post ?? null } };
});

route("DELETE", "/group-messages/:id", async (c) => {
  const id = Number(c.params.id);
  const msg = await q1<{ groupId: number; senderId: number }>(sql`
    select group_id as "groupId",sender_id as "senderId" from group_messages where id=${id}
  `);
  if (!msg) throw new HttpError(404,"Message not found.");
  const mine = await groupMember(msg.groupId,c.me.id);
  if (msg.senderId !== c.me.id && mine.role !== "admin") throw new HttpError(403,"You can't delete this message.");
  await db.execute(sql`delete from group_messages where id=${id}`);
  return { ok: true };
});

route("POST", "/group-messages/:id/react", async (c) => {
  const id = Number(c.params.id);
  const msg = await q1<{ groupId: number }>(sql`select group_id as "groupId" from group_messages where id=${id}`);
  if (!msg) throw new HttpError(404,"Message not found.");
  await groupMember(msg.groupId,c.me.id);
  const allowed = new Set(["heart","❤️","😂","😮","😢","🔥","👍","👎","🥰","🙏","💯"]);
  const emoji = typeof c.body.emoji === "string" && allowed.has(c.body.emoji) ? c.body.emoji : null;
  if (!emoji) await db.execute(sql`delete from group_message_reactions where message_id=${id} and user_id=${c.me.id}`);
  else await db.execute(sql`
    insert into group_message_reactions (message_id,user_id,emoji) values (${id},${c.me.id},${emoji})
    on conflict (message_id,user_id) do update set emoji=excluded.emoji
  `);
  return { ok: true };
});

export { conversations };
