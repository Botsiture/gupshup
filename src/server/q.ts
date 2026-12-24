/* eslint-disable @typescript-eslint/no-explicit-any */
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { sendPushToUser } from "./push";

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const TS = /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(\.\d+)?\+00$/;
function fixRows<T>(rows: Record<string, any>[]): T[] {
  // timestamptz comes back as "YYYY-MM-DD HH:mm:ss+00" – make it a proper ISO string (Safari-safe)
  for (const r of rows) for (const k in r) if (typeof r[k] === "string" && TS.test(r[k])) r[k] = r[k].replace(" ", "T").replace(/\+00$/, "Z");
  return rows as T[];
}
export async function q<T = any>(query: SQL): Promise<T[]> {
  // Cloudflare Hyperdrive caches read-only queries for up to 60s and never invalidates them on
  // writes, so a SELECT right after an UPDATE could return the previous row (settings, profile
  // privacy, follow state, counts all bounced back to the old value). A real volatile function
  // in the statement marks it uncacheable, so every read here is live.
  const fresh = sql`select _fresh.* from (${query}) as _fresh where random() >= 0`;
  const rows = (await db.execute(fresh)).rows as Record<string, any>[];
  return fixRows<T>(rows);
}
/** For writes that RETURN rows (INSERT/UPDATE ... RETURNING): never wrapped as a sub-select, never cached. */
export async function w1<T = any>(query: SQL): Promise<T | undefined> {
  const rows = (await db.execute(query)).rows as Record<string, any>[];
  return fixRows<T>(rows)[0];
}
export async function q1<T = any>(query: SQL): Promise<T | undefined> {
  return (await q<T>(query))[0];
}

/** viewer's relationship to a user column: 'none' | 'accepted' | 'pending' */
export const relOf = (v: number, col: SQL) =>
  sql`coalesce((select f.status from follows f where f.follower_id=${v} and f.following_id=${col}),'none')`;

/** columns for a compact user row (alias u) */
export const userRow = (v: number) =>
  sql`u.id, u.username, u.name, u.avatar_url as "avatarUrl", u.is_verified as verified, u.is_private as "isPrivate", ${relOf(v, sql`u.id`)} as rel`;

/** author (alias u) is visible to viewer v: public / mine / followed, and not blocked either way */
export const visible = (v: number) =>
  sql`((u.is_private=false or u.id=${v} or exists(select 1 from follows f where f.follower_id=${v} and f.following_id=u.id and f.status='accepted')) and not exists(select 1 from blocks b where (b.blocker_id=${v} and b.blocked_id=u.id) or (b.blocker_id=u.id and b.blocked_id=${v})))`;

export function listPosts(v: number, where: SQL, order: SQL, limit: number, offset = 0) {
  return q(sql`
    select p.id, p.user_id as "userId", u.username, u.name, u.avatar_url as "avatarUrl", u.is_verified as verified,
      p.caption, p.location, p.kind, p.filter, p.comments_off as "commentsOff",
      p.comments_limited as "commentsLimited", p.is_pinned as "isPinned", p.share_count as "shareCount",
      (p.hide_likes or u.hide_likes) as "hideLikes", p.created_at as "createdAt",
      coalesce(p.metadata, '{}'::jsonb) as metadata,
      coalesce((select json_agg(v.n order by v.option_index) from (
        select option_index, count(*)::int as n
        from post_poll_votes where post_id=p.id group by option_index
      ) v),'[]'::json) as "pollCounts",
      (select option_index from post_poll_votes where post_id=p.id and user_id=${v} limit 1) as "myPollVote",
      (select count(*) from likes l where l.post_id=p.id)::int as "likeCount",
      (select count(*) from comments c where c.post_id=p.id)::int as "commentCount",
      (select count(*) from post_views pv where pv.post_id=p.id)::int as "viewCount",
      (select count(*) from saves s2 where s2.post_id=p.id)::int as "saveCount",
      exists(select 1 from likes l where l.post_id=p.id and l.user_id=${v}) as liked,
      exists(select 1 from saves s where s.post_id=p.id and s.user_id=${v}) as saved,
      ${relOf(v, sql`u.id`)} as rel,
      coalesce((select json_agg(json_build_object('url',m.url,'type',m.type) order by m.position) from post_media m where m.post_id=p.id),'[]'::json) as media
    from posts p join users u on u.id=p.user_id
    where ${where} and ${visible(v)}
      and (
        coalesce(p.metadata->>'audience','everyone') <> 'followers'
        or p.user_id=${v}
        or exists(select 1 from follows af where af.follower_id=${v} and af.following_id=p.user_id and af.status='accepted')
      )
    order by ${order} limit ${limit} offset ${offset}`);
}

export async function canViewPost(v: number, postId: number) {
  const r = await q1(sql`
    select p.id from posts p join users u on u.id=p.user_id
    where p.id=${postId} and ${visible(v)}
      and (
        coalesce(p.metadata->>'audience','everyone') <> 'followers'
        or p.user_id=${v}
        or exists(select 1 from follows af where af.follower_id=${v} and af.following_id=p.user_id and af.status='accepted')
      )
  `);
  return !!r;
}

type Settings = {
  allowComments?: boolean;
  allowTags?: boolean;
  allowStoryReplies?: boolean;
  allowSharing?: boolean;
  storyAudience?: "everyone" | "close_friends";
  notifyLikes?: boolean;
  notifyComments?: boolean;
  notifyFollows?: boolean;
  notifyStoryLikes?: boolean;
  mutedWords?: string[];
};

const NOTIFY_SETTING: Record<string, keyof Settings> = {
  like: "notifyLikes",
  comment_like: "notifyLikes",
  comment: "notifyComments",
  reply: "notifyComments",
  mention: "notifyComments",
  follow: "notifyFollows",
  follow_request: "notifyFollows",
  follow_accept: "notifyFollows",
  story_like: "notifyStoryLikes",
};

export async function userSettings(userId: number): Promise<Settings> {
  const row = await q1<{ settings: Settings | null }>(sql`select coalesce(settings, '{}'::jsonb) as settings from users where id=${userId}`);
  return row?.settings && typeof row.settings === "object" ? row.settings : {};
}

export async function notify(
  userId: number,
  actorId: number,
  type: string,
  o: { postId?: number; commentId?: number; text?: string } = {},
) {
  if (userId === actorId) return;
  const key = NOTIFY_SETTING[type];
  if (key) {
    const prefs = await userSettings(userId);
    if (prefs[key] === false) return;
  }
  if (["like", "follow", "story_like", "comment_like"].includes(type)) {
    await db.execute(
      sql`delete from notifications where user_id=${userId} and actor_id=${actorId} and type=${type} and coalesce(post_id,0)=${o.postId ?? 0} and coalesce(comment_id,0)=${o.commentId ?? 0}`,
    );
  }
  const message = (o.text ?? "").trim().slice(0, 140);
  await db.insert(notifications).values({
    userId,
    actorId,
    type,
    postId: o.postId ?? null,
    commentId: o.commentId ?? null,
    text: message,
  });
  const actor = await q1<{ username: string; name: string }>(sql`select username,name from users where id=${actorId}`);
  const title = actor?.name || actor?.username || "Pinclips";
  const body = message || (type === "follow" ? "started following you." : "You have a new notification.");
  await sendPushToUser(userId, {
    title,
    body,
    url: o.postId ? "/p/" + o.postId : "/activity",
  });
}

export async function mentionNotify(text: string, actorId: number, postId: number, commentId?: number, skip: number[] = []) {
  const names = [
    ...new Set([...text.matchAll(/@([a-z0-9_.]{3,24})/gi)].map((m) => m[1].toLowerCase().replace(/\.+$/, ""))),
  ].slice(0, 10);
  if (!names.length) return;
  const rows = await q<{ id: number }>(
    sql`select id from users where username in (${sql.join(names.map((n) => sql`${n}`), sql`,`)}) and coalesce((settings->>'allowTags')::boolean, true)`,
  );
  for (const r of rows) if (!skip.includes(r.id)) await notify(r.id, actorId, "mention", { postId, commentId, text });
}

export async function counts(id: number) {
  return q1<{ notifications: number; messages: number }>(sql`
    select (select count(*) from notifications where user_id=${id} and not read)::int as notifications,
      ((select count(*) from messages m join conversations c on c.id=m.conversation_id
        where (c.user_a=${id} or c.user_b=${id}) and m.sender_id<>${id} and m.read_at is null)
       + (select count(*) from group_messages gm join group_members gmem on gmem.group_id=gm.group_id
          where gmem.user_id=${id} and gm.sender_id<>${id}
            and not exists(select 1 from group_message_reads r where r.message_id=gm.id and r.user_id=${id})))::int as messages`);
}

export async function meInfo(id: number) {
  const me = await q1(sql`
    select u.id,u.username,u.name,u.bio,u.website,u.avatar_url as "avatarUrl",u.banner_url as "bannerUrl",u.is_private as "isPrivate",
      u.is_verified as verified,u.hide_likes as "hideLikes", coalesce(u.settings, '{}'::jsonb) as settings,
      (select count(*) from posts p where p.user_id=u.id)::int as "postCount",
      (select count(*) from follows f where f.following_id=u.id and f.status='accepted')::int as followers,
      (select count(*) from follows f where f.follower_id=u.id and f.status='accepted')::int as following
    from users u where u.id=${id}`);
  return { me, counts: await counts(id) };
}

/** Feed/explore filters: hidden by a mute, or a word in the viewer's muted words list. */
export const mutedPostFilter = (v: number) => sql`
  not exists(select 1 from mutes mu where mu.user_id=${v} and mu.muted_id=p.user_id)
  and not exists(select 1 from not_interested_posts nip where nip.user_id=${v} and nip.post_id=p.id)
  and not exists(
    select 1 from jsonb_array_elements_text(
      case when jsonb_typeof((select settings->'mutedWords' from users where id=${v})) = 'array'
        then (select settings->'mutedWords' from users where id=${v}) else '[]'::jsonb end
    ) as mw(word)
    where length(trim(mw.word)) > 1 and p.caption ilike '%' || trim(mw.word) || '%'
  )`;

/** A story (alias s, user alias u) visible to viewer v: not close-friends-only, or viewer is a close friend. */
export const storyAudienceOk = (v: number) => sql`
  (coalesce(u.settings->>'storyAudience', 'everyone') <> 'close_friends'
    or u.id=${v}
    or exists(select 1 from close_friends cf where cf.user_id=u.id and cf.friend_id=${v}))`;
