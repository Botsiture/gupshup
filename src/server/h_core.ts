/* eslint-disable @typescript-eslint/no-explicit-any */
import { and, eq, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { blocks, closeFriends, favorites, follows, mutes, postAlerts, reports, users } from "@/db/schema";
import { checkPw, endSession, hashPw, startSession } from "./auth";
import { HttpError, counts, listPosts, meInfo, notify, q, q1, relOf, storyAudienceOk, userRow, userSettings, visible } from "./q";
import { route } from "./registry";

const USERNAME = /^[a-z0-9_.]{3,24}$/;
const esc = (s: string) => s.replace(/[\\%_]/g, "\\$&");

/* ---------------- authentication ---------------- */
route(
  "POST",
  "/auth/signup",
  async (c) => {
    const email = String(c.body.email || "").trim().toLowerCase();
    const name = String(c.body.name || "").trim().slice(0, 50);
    const password = String(c.body.password || "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Enter a valid email address.");
    if (password.length < 8) throw new HttpError(400, "Password must be at least 8 characters.");
    if (await q1(sql`select 1 from users where lower(email)=${email}`)) throw new HttpError(409, "An account with this email already exists.");
    const base = (email.split("@")[0].toLowerCase().replace(/[^a-z0-9_.]/g, "").replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "").slice(0, 18) || "pixora");
    let username = base;
    let suffix = 1;
    while (await q1(sql`select 1 from users where username=${username}`)) {
      username = `${base.slice(0, 18)}${suffix++}`;
    }
    const [u] = await db.insert(users).values({ username, email, name: name || username, passwordHash: hashPw(password) }).returning({ id: users.id });
    await db.execute(sql`insert into follows (follower_id, following_id, status)
      select ${u.id}, d.id, 'accepted' from users d where d.is_demo order by d.id limit 6 on conflict do nothing`);
    const back = await q<{ id: number }>(sql`select id from users where is_demo order by id limit 3`);
    for (const b of back) {
      await db.execute(sql`insert into follows (follower_id, following_id, status) values (${b.id}, ${u.id}, 'accepted') on conflict do nothing`);
      await notify(u.id, b.id, "follow");
    }
    await startSession(u.id);
    return { ok: true };
  },
  true,
);

route(
  "POST",
  "/auth/login",
  async (c) => {
    const email = String(c.body.email || "").trim().toLowerCase();
    const password = String(c.body.password || "");
    const r = await q1(sql`select id, password_hash as h from users where lower(email)=${email}`);
    if (!r || !checkPw(password, r.h)) throw new HttpError(401, "Email or password is incorrect.");
    await startSession(r.id);
    return { ok: true };
  },
  true,
);

route("POST", "/auth/logout", async () => {
  await endSession();
  return { ok: true };
});

/* ---------------- me ---------------- */
route("GET", "/me", (c) => meInfo(c.me.id));
route("GET", "/counts", (c) => counts(c.me.id));

route("PATCH", "/me", async (c) => {
  const b = c.body;
  const patch: Partial<typeof users.$inferInsert> = {};
  if (typeof b.name === "string") patch.name = b.name.trim().slice(0, 50) || c.me.name;
  if (typeof b.bio === "string") patch.bio = b.bio.slice(0, 200);
  if (typeof b.website === "string") patch.website = b.website.trim().slice(0, 100);
  if (b.avatarUrl === null || (typeof b.avatarUrl === "string" && b.avatarUrl.startsWith("/api/media/"))) patch.avatarUrl = b.avatarUrl;
  if (b.bannerUrl === null || (typeof b.bannerUrl === "string" && b.bannerUrl.startsWith("/api/media/"))) patch.bannerUrl = b.bannerUrl;
  if (typeof b.hideLikes === "boolean") patch.hideLikes = b.hideLikes;
  if (typeof b.isPrivate === "boolean") {
    patch.isPrivate = b.isPrivate;
    if (!b.isPrivate) await db.update(follows).set({ status: "accepted" }).where(and(eq(follows.followingId, c.me.id), eq(follows.status, "pending")));
  }
  if (typeof b.username === "string" && b.username.trim().toLowerCase() !== c.me.username) {
    const un = b.username.trim().toLowerCase();
    if (!USERNAME.test(un)) throw new HttpError(400, "Username must be 3–24 characters and may contain letters, numbers, underscores, or periods.");
    if (await q1(sql`select 1 from users where username=${un}`)) throw new HttpError(409, "That username is already taken.");
    patch.username = un;
  }
  if (Object.keys(patch).length) await db.update(users).set(patch).where(eq(users.id, c.me.id));
  return meInfo(c.me.id);
});

route("PATCH", "/me/settings", async (c) => {
  const b = c.body && typeof c.body === "object" ? c.body : {};
  const next: Record<string, unknown> = {};
  for (const key of ["allowComments", "allowTags", "allowStoryReplies", "allowSharing", "notifyLikes", "notifyComments", "notifyFollows", "notifyStoryLikes"] as const) {
    if (typeof b[key] === "boolean") next[key] = b[key];
  }
  if (b.storyAudience === "everyone" || b.storyAudience === "close_friends") next.storyAudience = b.storyAudience;
  if (Array.isArray(b.mutedWords)) {
    next.mutedWords = [...new Set(b.mutedWords.map((w: unknown) => String(w).trim().toLowerCase()).filter((w: string) => w.length >= 2 && w.length <= 30))].slice(0, 20);
  }
  if (Object.keys(next).length) {
    await db.execute(sql`update users set settings = coalesce(settings, '{}'::jsonb) || ${JSON.stringify(next)}::jsonb where id=${c.me.id}`);
  }
  const settings = await userSettings(c.me.id);
  return { settings };
});

/* ---------------- settings & activity ---------------- */
route("GET", "/settings/summary", async (c) => {
  const v = c.me.id;
  const row = await q1(sql`
    select
      (select count(*) from close_friends where user_id=${v})::int as "closeFriends",
      (select count(*) from blocks where blocker_id=${v})::int as blocked,
      (select count(*) from mutes where user_id=${v})::int as muted,
      (select count(*) from favorites where user_id=${v})::int as favorites,
      (select count(*) from saves where user_id=${v})::int as saved,
      (select count(*) from stories where user_id=${v})::int as archived,
      (select count(*) from highlights where user_id=${v})::int as highlights,
      (select count(*) from follows where following_id=${v} and status='pending')::int as requests,
      (select count(*) from notifications where user_id=${v} and not read)::int as notifications
  `);
  return row;
});

route("GET", "/close-friends", async (c) => {
  const v = c.me.id;
  const items = await q(sql`
    select ${userRow(v)}, cf.created_at as "addedAt"
    from close_friends cf join users u on u.id=cf.friend_id
    where cf.user_id=${v} order by cf.created_at desc
  `);
  return { items };
});

route("GET", "/mutes", async (c) => {
  const v = c.me.id;
  const items = await q(sql`
    select ${userRow(v)}, mu.created_at as "mutedAt"
    from mutes mu join users u on u.id=mu.muted_id
    where mu.user_id=${v} order by mu.created_at desc
  `);
  return { items };
});

route("GET", "/favorites", async (c) => {
  const v = c.me.id;
  const items = await q(sql`
    select ${userRow(v)}, fav.created_at as "favoritedAt"
    from favorites fav join users u on u.id=fav.favorite_id
    where fav.user_id=${v} order by fav.created_at desc
  `);
  return { items };
});

route("GET", "/me/export", async (c) => {
  const v = c.me.id;
  const [user] = await q(sql`select username, name, bio, website, created_at as "createdAt" from users where id=${v}`);
  const posts_ = await q(sql`
    select p.id, p.kind, p.caption, left(coalesce(p.location,''), 80) as location, p.created_at as "createdAt",
      coalesce((select json_agg(json_build_object('url', m.url, 'type', m.type) order by m.position) from post_media m where m.post_id=p.id), '[]'::json) as media
    from posts p where p.user_id=${v} order by p.id desc
  `);
  const stories_ = await q(sql`select id, type, text, url, created_at as "createdAt" from stories where user_id=${v} order by id desc`);
  const comments_ = await q(sql`select c.id, c.post_id as "postId", c.body, c.created_at as "createdAt" from comments c where c.user_id=${v} order by c.id desc`);
  const following = await q(sql`select u.username from follows f join users u on u.id=f.following_id where f.follower_id=${v} and f.status='accepted'`);
  const followers = await q(sql`select u.username from follows f join users u on u.id=f.follower_id where f.following_id=${v} and f.status='accepted'`);
  return { exportedAt: new Date().toISOString(), user, posts: posts_, stories: stories_, comments: comments_, following, followers };
});

route("POST", "/users/:username/mute", async (c) => {
  const me = c.me.id;
  const target = await q1<{ id: number }>(sql`select id from users where username=${c.params.username.toLowerCase()}`);
  if (!target || target.id === me) throw new HttpError(404, "Account not found.");
  const on = c.body.on !== false;
  if (on) await db.insert(mutes).values({ userId: me, mutedId: target.id }).onConflictDoNothing();
  else await db.delete(mutes).where(and(eq(mutes.userId, me), eq(mutes.mutedId, target.id)));
  return { muted: on };
});

route("POST", "/users/:username/favorite", async (c) => {
  const me = c.me.id;
  const target = await q1<{ id: number }>(sql`select id from users where username=${c.params.username.toLowerCase()}`);
  if (!target || target.id === me) throw new HttpError(404, "Account not found.");
  const on = c.body.on !== false;
  if (on) await db.insert(favorites).values({ userId: me, favoriteId: target.id }).onConflictDoNothing();
  else await db.delete(favorites).where(and(eq(favorites.userId, me), eq(favorites.favoriteId, target.id)));
  return { favorite: on };
});

route("POST", "/me/password", async (c) => {
  if (!checkPw(String(c.body.current || ""), c.me.passwordHash)) throw new HttpError(400, "Current password is incorrect.");
  const n = String(c.body.next || "");
  if (n.length < 6) throw new HttpError(400, "New password must be at least 6 characters long.");
  await db.update(users).set({ passwordHash: hashPw(n) }).where(eq(users.id, c.me.id));
  return { ok: true };
});

route("DELETE", "/me", async (c) => {
  if (!checkPw(String(c.body.password || ""), c.me.passwordHash)) throw new HttpError(400, "Password is incorrect.");
  await db.delete(users).where(eq(users.id, c.me.id));
  await endSession();
  return { ok: true };
});

/* ---------------- profiles ---------------- */
// Lightweight refresh for locally remembered users (e.g. recent searches) so
// their name and avatar stay current after a profile change.
route("GET", "/lookup/users", async (c) => {
  const names = [
    ...new Set(
      String(c.query.get("usernames") || "")
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter((s) => USERNAME.test(s)),
    ),
  ].slice(0, 12);
  if (!names.length) return { users: [] };
  const users_ = await q(sql`
    select u.username, u.name, u.avatar_url as "avatarUrl"
    from users u
    where u.username in (${sql.join(names.map((n) => sql`${n}`), sql`, `)})
      and not exists(select 1 from blocks b where (b.blocker_id=${c.me.id} and b.blocked_id=u.id) or (b.blocker_id=u.id and b.blocked_id=${c.me.id}))
  `);
  return { users: users_ };
});

route("GET", "/users/:username", async (c) => {
  const v = c.me.id;
  const u = await q1(sql`
    select u.id,u.username,u.name,u.bio,u.website,u.avatar_url as "avatarUrl",u.banner_url as "bannerUrl",u.is_private as "isPrivate",u.is_verified as verified,
      (select count(*) from posts p where p.user_id=u.id)::int as "postCount",
      (select count(*) from follows f where f.following_id=u.id and f.status='accepted')::int as followers,
      (select count(*) from follows f where f.follower_id=u.id and f.status='accepted')::int as following,
      ${relOf(v, sql`u.id`)} as rel,
      exists(select 1 from follows f where f.follower_id=u.id and f.following_id=${v} and f.status='accepted') as "followsMe",
      exists(select 1 from blocks b where b.blocker_id=${v} and b.blocked_id=u.id) as blocked,
      exists(select 1 from close_friends cf where cf.user_id=${v} and cf.friend_id=u.id) as "isCloseFriend",
      exists(select 1 from mutes m where m.user_id=${v} and m.muted_id=u.id) as "isMuted",
      exists(select 1 from favorites fav where fav.user_id=${v} and fav.favorite_id=u.id) as "isFavorite",
      exists(select 1 from post_alerts pa where pa.user_id=${v} and pa.target_id=u.id) as "alertOn",
      exists(select 1 from stories s where s.user_id=u.id and s.expires_at>now() and ${storyAudienceOk(v)}) as "hasStory",
      exists(select 1 from stories s where s.user_id=u.id and s.expires_at>now() and ${storyAudienceOk(v)} and not exists(select 1 from story_views sv where sv.story_id=s.id and sv.user_id=${v})) as "storyUnseen"
    from users u where u.username=${c.params.username.toLowerCase()}
      and not exists(select 1 from blocks b where b.blocker_id=u.id and b.blocked_id=${v})`);
  if (!u) throw new HttpError(404, "Account not found.");
  const canView = !u.blocked && (!u.isPrivate || u.id === v || u.rel === "accepted");
  const highlights = canView
    ? await q(sql`select h.id, h.title, h.cover_url as "coverUrl", h.cover_bg as bg
        from highlights h where h.user_id=${u.id} order by h.id desc`)
    : [];
  // Instagram's "Followed by X and Y": accounts this viewer already follows that also follow this profile.
  const followedBy = u.id === v || u.blocked
    ? []
    : await q<{ username: string; name: string; avatarUrl: string | null }>(sql`
        select u2.username, u2.name, u2.avatar_url as "avatarUrl"
        from follows f join users u2 on u2.id=f.follower_id
        where f.following_id=${u.id} and f.status='accepted' and u2.id<>${v}
          and exists(select 1 from follows f2 where f2.follower_id=${v} and f2.following_id=u2.id and f2.status='accepted')
          and not exists(select 1 from blocks b where (b.blocker_id=${v} and b.blocked_id=u2.id) or (b.blocker_id=u2.id and b.blocked_id=${v}))
        order by f.created_at desc limit 3`);
  return { user: u, canView, isMe: u.id === v, highlights, followedBy };
});

/* Instagram: profile bell — get notified when this account posts */
route("POST", "/users/:username/alert", async (c) => {
  const me = c.me.id;
  const t = await q1(sql`select id from users where username=${c.params.username.toLowerCase()}`);
  if (!t) throw new HttpError(404, "Account not found.");
  if (c.body.on === false) await db.delete(postAlerts).where(and(eq(postAlerts.userId, me), eq(postAlerts.targetId, t.id)));
  else await db.insert(postAlerts).values({ userId: me, targetId: t.id }).onConflictDoNothing();
  return { alertOn: c.body.on !== false };
});

/* Instagram: the reposts tab on a profile */
route("GET", "/users/:username/reposts", async (c) => {
  const v = c.me.id;
  const u = await q1(sql`select id, is_private as "isPrivate", ${relOf(v, sql`u.id`)} as rel from users u where username=${c.params.username.toLowerCase()}`);
  if (!u) throw new HttpError(404, "Account not found.");
  if (u.isPrivate && u.id !== v && u.rel !== "accepted") return { items: [], next: null, locked: true };
  const off = Number(c.query.get("cursor") || 0);
  const items = await listPosts(
    v,
    sql`exists(select 1 from reposts rp where rp.post_id=p.id and rp.user_id=${u.id})`,
    sql`p.id desc`,
    24,
    off,
  );
  return { items, next: items.length === 24 ? off + 24 : null };
});

route("GET", "/users/:username/posts", async (c) => {
  const v = c.me.id;
  const u = await q1(sql`select id, username, is_private as "isPrivate", ${relOf(v, sql`u.id`)} as rel from users u where username=${c.params.username.toLowerCase()}`);
  if (!u) throw new HttpError(404, "Account not found.");
  if (u.isPrivate && u.id !== v && u.rel !== "accepted") return { items: [], next: null, locked: true };
  const kind = c.query.get("kind") || "all";
  const off = Number(c.query.get("cursor") || 0);
  const where =
    kind === "reel"
      ? sql`p.user_id=${u.id} and p.kind='reel'`
      : kind === "tagged"
        ? sql`p.caption ~* ${"@" + u.username.replace(/\./g, "\\.") + "([^[:alnum:]_.]|$)"} and p.user_id<>${u.id}`
        : sql`p.user_id=${u.id}`;
  // Instagram: pinned posts float to the top of the profile grid.
  const items = await listPosts(v, where, kind === "all" ? sql`p.is_pinned desc, p.id desc` : sql`p.id desc`, 24, off);
  return { items, next: items.length === 24 ? off + 24 : null };
});

route("GET", "/saved", async (c) => {
  const off = Number(c.query.get("cursor") || 0);
  const items = await listPosts(
    c.me.id,
    sql`exists(select 1 from saves s where s.post_id=p.id and s.user_id=${c.me.id})`,
    sql`(select s.created_at from saves s where s.post_id=p.id and s.user_id=${c.me.id}) desc`,
    24,
    off,
  );
  return { items, next: items.length === 24 ? off + 24 : null };
});

async function userList(c: { me: { id: number }; params: Record<string, string> }, dir: "followers" | "following") {
  const v = c.me.id;
  const t = await q1(sql`select id, is_private as "isPrivate", ${relOf(v, sql`u.id`)} as rel from users u where username=${c.params.username.toLowerCase()}`);
  if (!t) throw new HttpError(404, "Account not found.");
  if (t.isPrivate && t.id !== v && t.rel !== "accepted") throw new HttpError(403, "This account is private.");
  const [a, b] = dir === "followers" ? [sql`f.following_id`, sql`f.follower_id`] : [sql`f.follower_id`, sql`f.following_id`];
  const items = await q(sql`select ${userRow(v)} from follows f join users u on u.id=${b} where ${a}=${t.id} and f.status='accepted' order by f.created_at desc limit 200`);
  return { items: items.map((x: any) => ({ ...x, isMe: x.id === v })) };
}
route("GET", "/users/:username/followers", (c) => userList(c, "followers"));
route("GET", "/users/:username/following", (c) => userList(c, "following"));

/* ---------------- follow / block / report ---------------- */
route("POST", "/users/:username/follow", async (c) => {
  const me = c.me.id;
  const t = await q1(sql`select id, is_private as "isPrivate" from users where username=${c.params.username.toLowerCase()}`);
  if (!t) throw new HttpError(404, "Account not found.");
  if (t.id === me) throw new HttpError(400, "You can't follow your own account");
  await db.execute(sql`delete from notifications where user_id=${t.id} and actor_id=${me} and type in ('follow','follow_request')`);
  if (c.body.on === false) {
    await db.delete(follows).where(and(eq(follows.followerId, me), eq(follows.followingId, t.id)));
    await db.delete(closeFriends).where(and(eq(closeFriends.userId, me), eq(closeFriends.friendId, t.id)));
    return { rel: "none" };
  }
  if (await q1(sql`select 1 from blocks b where (b.blocker_id=${me} and b.blocked_id=${t.id}) or (b.blocker_id=${t.id} and b.blocked_id=${me})`))
    throw new HttpError(403, "This account can't be followed.");
  const status = t.isPrivate ? "pending" : "accepted";
  await db.execute(sql`insert into follows (follower_id, following_id, status) values (${me}, ${t.id}, ${status}) on conflict do nothing`);
  const rel = (await q1(sql`select status from follows where follower_id=${me} and following_id=${t.id}`))?.status ?? status;
  await notify(t.id, me, rel === "pending" ? "follow_request" : "follow");
  return { rel };
});

route("POST", "/requests/:userId", async (c) => {
  const other = Number(c.params.userId);
  await db.execute(sql`delete from notifications where user_id=${c.me.id} and actor_id=${other} and type='follow_request'`);
  if (c.body.accept) {
    await db.update(follows).set({ status: "accepted" }).where(and(eq(follows.followerId, other), eq(follows.followingId, c.me.id), eq(follows.status, "pending")));
    await notify(other, c.me.id, "follow_accept");
    await notify(c.me.id, other, "follow");
  } else {
    await db.delete(follows).where(and(eq(follows.followerId, other), eq(follows.followingId, c.me.id), eq(follows.status, "pending")));
  }
  return { ok: true };
});

route("POST", "/users/:username/close-friends", async (c) => {
  const me = c.me.id;
  const target = await q1<{ id: number }>(sql`select id from users where username=${c.params.username.toLowerCase()}`);
  if (!target || target.id === me) throw new HttpError(404, "Account not found.");
  const follow = await q1<{ status: string }>(sql`select status from follows where follower_id=${me} and following_id=${target.id}`);
  if (follow?.status !== "accepted") throw new HttpError(403, "Follow this account before adding it to Close Friends.");
  if (c.body.on === false) {
    await db.delete(closeFriends).where(and(eq(closeFriends.userId, me), eq(closeFriends.friendId, target.id)));
  } else {
    await db.insert(closeFriends).values({ userId: me, friendId: target.id }).onConflictDoNothing();
  }
  return { isCloseFriend: c.body.on !== false };
});

route("POST", "/users/:username/block", async (c) => {
  const t = await q1(sql`select id from users where username=${c.params.username.toLowerCase()}`);
  if (!t || t.id === c.me.id) throw new HttpError(400, "This action isn't available.");
  if (c.body.on === false) {
    await db.delete(blocks).where(and(eq(blocks.blockerId, c.me.id), eq(blocks.blockedId, t.id)));
  } else {
    await db.execute(sql`insert into blocks (blocker_id, blocked_id) values (${c.me.id}, ${t.id}) on conflict do nothing`);
    await db.delete(follows).where(or(and(eq(follows.followerId, c.me.id), eq(follows.followingId, t.id)), and(eq(follows.followerId, t.id), eq(follows.followingId, c.me.id))));
    await db.delete(closeFriends).where(or(and(eq(closeFriends.userId, c.me.id), eq(closeFriends.friendId, t.id)), and(eq(closeFriends.userId, t.id), eq(closeFriends.friendId, c.me.id))));
  }
  return { blocked: c.body.on !== false };
});

route("POST", "/users/:username/report", async (c) => {
  const t = await q1(sql`select id from users where username=${c.params.username.toLowerCase()}`);
  if (!t) throw new HttpError(404, "Account not found.");
  await db.insert(reports).values({ reporterId: c.me.id, targetType: "user", targetId: t.id, reason: String(c.body.reason || "").slice(0, 200) });
  return { ok: true };
});

route("GET", "/blocked", async (c) => ({
  items: await q(sql`select u.id, u.username, u.name, u.avatar_url as "avatarUrl", u.is_verified as verified from blocks b join users u on u.id=b.blocked_id where b.blocker_id=${c.me.id} order by b.created_at desc`),
}));

/* ---------------- discovery ---------------- */
route("GET", "/search", async (c) => {
  const v = c.me.id;
  const term = (c.query.get("q") || "").trim().replace(/^[@#]/, "");
  if (!term) return { users: [], tags: [] };
  const pat = `%${esc(term)}%`;
  const users_ = await q(sql`
    select ${userRow(v)}, (select count(*) from follows f where f.following_id=u.id and f.status='accepted')::int as followers
    from users u
    where (u.username ilike ${pat} or u.name ilike ${pat}) and u.id<>${v}
      and not exists(select 1 from blocks b where (b.blocker_id=${v} and b.blocked_id=u.id) or (b.blocker_id=u.id and b.blocked_id=${v}))
    order by (u.username ilike ${esc(term) + "%"}) desc, followers desc limit 10`);
  const tags = await q(sql`
    select lower((t.m)[1]) as tag, count(*)::int as n from posts p, regexp_matches(p.caption, '#([[:alnum:]_]+)', 'g') as t(m)
    where lower((t.m)[1]) like ${esc(term.toLowerCase()) + "%"} group by 1 order by n desc limit 6`);
  return { users: users_, tags };
});

route("GET", "/trending", async () => ({
  tags: await q(sql`
    select lower((t.m)[1]) as tag, count(*)::int as n from posts p, regexp_matches(p.caption, '#([[:alnum:]_]+)', 'g') as t(m)
    where p.created_at > now() - interval '60 days' group by 1 order by n desc, tag limit 10`),
}));

route("GET", "/suggestions", async (c) => {
  const v = c.me.id;
  const lim = Math.min(Number(c.query.get("limit") || 6), 20);
  const items = await q(sql`
    select ${userRow(v)}, (select count(*) from follows f where f.following_id=u.id and f.status='accepted')::int as followers,
      (select count(*) from follows f1 join follows f2 on f2.follower_id=f1.following_id and f2.following_id=u.id and f2.status='accepted' where f1.follower_id=${v} and f1.status='accepted')::int as mutual
    from users u
    where u.id<>${v} and not exists(select 1 from follows f where f.follower_id=${v} and f.following_id=u.id)
      and not exists(select 1 from blocks b where (b.blocker_id=${v} and b.blocked_id=u.id) or (b.blocker_id=u.id and b.blocked_id=${v}))
    order by mutual desc, followers desc, u.id limit ${lim}`);
  return { items };
});

route("GET", "/share/targets", async (c) => {
  const v = c.me.id;
  const items = await q(sql`
    select ${userRow(v)} from users u
    where u.id<>${v} and (exists(select 1 from follows f where f.follower_id=${v} and f.following_id=u.id and f.status='accepted')
      or exists(select 1 from conversations cv where (cv.user_a=${v} and cv.user_b=u.id) or (cv.user_b=${v} and cv.user_a=u.id)))
      and not exists(select 1 from blocks b where (b.blocker_id=${v} and b.blocked_id=u.id) or (b.blocker_id=u.id and b.blocked_id=${v}))
    order by u.name limit 60`);
  return { items };
});

/* ---------------- notifications ---------------- */
route("GET", "/notifications", async (c) => {
  const v = c.me.id;
  const items = await q(sql`
    select n.id, n.type, n.text, n.read, n.created_at as "createdAt", n.post_id as "postId", n.comment_id as "commentId",
      a.id as "actorId", a.username, a.name, a.avatar_url as "avatarUrl", a.is_verified as verified,
      (select m.url from post_media m where m.post_id=n.post_id order by m.position limit 1) as thumb,
      (select m.type from post_media m where m.post_id=n.post_id order by m.position limit 1) as "thumbType",
      ${relOf(v, sql`a.id`)} as rel,
      exists(select 1 from follows f where f.follower_id=a.id and f.following_id=${v} and f.status='pending') as pending
    from notifications n join users a on a.id=n.actor_id
    where n.user_id=${v} order by n.id desc limit 80`);
  return { items };
});

route("POST", "/notifications/read", async (c) => {
  await db.execute(sql`update notifications set read=true where user_id=${c.me.id} and not read`);
  return counts(c.me.id);
});

export { visible };
