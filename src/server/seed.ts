/* eslint-disable @typescript-eslint/no-explicit-any */
import { sql } from "drizzle-orm";
import { db } from "@/db";
import {
  comments,
  conversations,
  follows,
  highlightStories,
  highlights,
  likes,
  messages,
  notifications,
  postMedia,
  posts,
  saves,
  stories,
  storyViews,
  users,
} from "@/db/schema";
import { hashPw } from "./auth";

export const DEMO_PASSWORD = "pulse123";

const px = (id: number, w = 800, h = 1000, ext = "jpeg") =>
  `https://images.pexels.com/photos/${id}/pexels-photo-${id}.${ext}?auto=compress&cs=tinysrgb&fit=crop&w=${w}&h=${h}`;
const TRAVEL = [41238365, 41238373, 4777178, 6114008, 28636808, 4791618, 13415498, 41089481, 40216672, 13457599];
const FOOD = [16308804, 16005658, 16005659, 16005653, 12298301, 38834635, 16005649, 16005654, 28553329, 12436195];
const CITY = [16408142, 21579377, 16766917, 40293118, 12627513, 19467128, 142851, 18541730, 17673997, 19995583];
const SELF = [16160801, 36586364, 34081654, 27544052, 16160855, 16160859, 16160871, 16160952, 977418];
const T = (...i: number[]) => i.map((k) => px(TRAVEL[k]));
const F = (...i: number[]) => i.map((k) => px(FOOD[k], 800, 1000));
const C = (...i: number[]) => i.map((k) => px(CITY[k]));
const S = (...i: number[]) => i.map((k) => px(SELF[k], 800, 1000));
const vid = (id: number, f: string) => `https://videos.pexels.com/video-files/${id}/${f}`;
const CLIPS = [
  vid(7624175, "7624175-hd_1080_1920_25fps.mp4"),
  vid(7218144, "7218144-hd_1080_1920_25fps.mp4"),
  vid(4599003, "4599003-hd_1080_1920_29fps.mp4"),
  vid(8366022, "8366022-hd_1080_1920_25fps.mp4"),
  vid(6174521, "6174521-hd_1080_1920_30fps.mp4"),
  vid(8688888, "8688888-hd_1080_1920_25fps.mp4"),
  vid(8688882, "8688882-hd_1080_1920_25fps.mp4"),
  vid(7804385, "7804385-hd_1080_1920_25fps.mp4"),
];

const U: { u: string; n: string; av: string | null; bio: string; v?: boolean; web?: string }[] = [
  { u: "demo", n: "Demo Dost", av: px(977418, 400, 400), bio: "Yahan sab kuch chalta hai\nDemo account — khelo, scroll karo, mast raho", web: "github.com" },
  { u: "aisha.explores", n: "Aisha Khan", av: px(16160871, 400, 400), bio: "Chai > coffee\nTravel, tabs & tadka", v: true },
  { u: "leo.frames", n: "Leo Park", av: px(29615996, 400, 400, "png"), bio: "Photos • Films • Late-night walks" },
  { u: "kabir.on.road", n: "Kabir Singh", av: px(27544052, 400, 400), bio: "Bike + backpack + bakwaas", v: true },
  { u: "arjun.ghumakkad", n: "Arjun Rao", av: px(34081654, 400, 400), bio: "Ghumakkad by nature" },
  { u: "nova.pixels", n: "Nova", av: px(16160801, 400, 400), bio: "Designer by day, meme dealer by night" },
  { u: "dev.codes", n: "Dev Malhotra", av: px(16160855, 400, 400), bio: "console.log('hello chai')" },
  { u: "sam.eats", n: "Sam Rivera", av: px(16160859, 400, 400), bio: "Khana hi zindagi hai" },
  { u: "rohan.reels", n: "Rohan Mehta", av: px(16160952, 400, 400), bio: "Reels, reels aur sirf reels" },
  { u: "tara.moves", n: "Tara Sen", av: px(36586364, 400, 400), bio: "Dance • Dil • Drama" },
  { u: "meher.mood", n: "Meher Kaur", av: null, bio: "Mood: depends on the chai" },
  { u: "zoya.daily", n: "Zoya Ali", av: null, bio: "Daily dose of random" },
];

// [user, media[], caption, location, hours ago]
const POSTS: [number, string[], string, string | null, number][] = [
  [0, S(8), "Pehla post! Chai ready hai, ab bas scroll karna hai #firstpost #chai", "Meri chhat se", 70],
  [1, T(0, 1), "Subah ki pehli chai aur ye nazara #travel #chai #mountains", "Trentino, Italy", 2],
  [2, C(0, 2, 7), "Raat ki sadkein, aur main swipe karo teeno dekho #nightwalk #citylights", "Warsaw", 4],
  [3, T(2), "Jab rasta khatam ho jaye, tab asli safar shuru hota hai #roadtrip #ghumakkad", "Leh-Ladakh", 6],
  [7, F(5), "Pani puri ke bina zindagi adhoori hai #streetfood #panipuri #foodie", "Mumbai", 7],
  [4, T(3, 4, 5), "Teen din, teen jheelein, zero network #travel #nature #offline", "Himachal", 9],
  [5, C(1), "Design inspo hai ya sirf sadak? Dono #design #inspo", "Warsaw", 11],
  [6, C(4), "Debugging at 3am hits different #devlife #nightowl", null, 13],
  [7, F(1, 3, 4), "Raat ka bazaar = mera favourite jagah #streetfood #bazaar #mumbai", "Mumbai", 15],
  [9, S(1), "Sunday mood: kuch nahi karna, bas vibe karna #sundaymood #vibes", null, 17],
  [1, T(6), "Reflection > everything #mountains #lake #peace", "Ranya", 20],
  [2, C(3), "Light trails > traffic jam (lol) #longexposure #citylights", "Brussels", 22],
  [3, T(7, 8), "Jahan dil kahe wahin ruk jao #travel #sunset #roadtrip", "Lake Como", 26],
  [10, S(6), "Aaj ka mood: chill #mood #chill", null, 28],
  [4, T(9), "Resort ke peeche ye nazara dekha? Booking kar lo #travel #wanderlust", "Turkey", 30],
  [11, F(8), "Kerala ka raat wala bazaar — rang hi rang #kerala #streetfood #nightmarket", "Thiruvananthapuram", 33],
  [8, C(5, 6), "Shehar ki raatein, kahaniyon se bhari #city #nightlife", null, 36],
  [5, S(5), "Weekend plan: kuch bhi nahi #weekend #relax", null, 40],
  [1, T(4), "Upar se dekho toh duniya kitni choti lagti hai #aerial #travel", "Rila, Bulgaria", 44],
  [7, F(0, 6), "Bhaiya ek aur plate dena #foodie #streetfood #yum", "Istanbul", 48],
  [6, S(4), "Hoodie weather aa gaya finally #ootd #hoodie", null, 52],
  [2, C(8, 9), "Neon lights, wet roads, no plans #filmlook #night", "Mexico City", 56],
  [9, S(1), "Dance practice ke baad ka face #dance #practice", null, 60],
  [3, T(5, 0), "Mountains calling and I must go #mountains #camping", "Dolomites", 64],
  [0, T(7), "Demo ka pehla travel post #travel #demo", "Kahin door", 66],
  [4, F(7), "Chai-sutta aur gappe, mera therapist #chai #tapri", "Pune", 72],
  [8, S(7), "Behind the scenes of the next reel #bts #reels", null, 78],
  [10, T(8), "Sunset < Sunrise? Debate shuru #sunrise #sunset", null, 84],
  [11, C(6), "Raat ke 2 baje ki chai #midnight #chai", null, 90],
  [5, C(9), "Skyline therapy #skyline #city", "Downtown", 96],
  [0, F(5), "Demo bhi khana khata hai #foodie #demo", null, 100],
];

const CLIPPOSTS: [number, number, string, string | null, number][] = [
  [8, 4, "Ye step try karo, mushkil nahi hai #dance #reels #trending", null, 5],
  [1, 2, "Sunset therapy #sunset #beach #reels", "Goa", 8],
  [9, 5, "Friends + music = full paisa vasool #party #friends #reels", null, 12],
  [3, 3, "Lehron ki awaaz, dil ko sukoon #ocean #peace #reels", "Gokarna", 19],
  [5, 0, "Scroll karte karte time kahan gaya? #relatable #reels #meme", null, 25],
  [7, 1, "Croissant shoot karte karte aadha kha liya #foodie #bts #reels", null, 31],
  [8, 6, "Weekend vibes on repeat #weekend #dance #reels", null, 46],
  [0, 7, "Demo ka pehla clip #demo #reels", null, 50],
];

const COMMENTS = [
  "Wah kya baat hai!", "Bhai ye toh next level hai", "Mast!! kahan ki hai ye?", "Itna sundar", "Chai pe bula lo na",
  "Ye vibe hi alag hai", "Save kar liya", "Legend hai tu", "Mujhe bhi le chalo next time", "Sach me??", "Dil jeet liya",
  "Pehle kyun nahi dikhaya ye", "Wallpaper ban gaya mera", "Isko toh repeat pe dekhna padega",
];

const GRAD = [
  "linear-gradient(135deg,#c6f432,#0a3d8f)",
  "linear-gradient(135deg,#ff6bbb,#7c3aed)",
  "linear-gradient(135deg,#ffa640,#e0452b)",
  "linear-gradient(135deg,#2fd1c5,#1d3b8f)",
  "linear-gradient(135deg,#a99bff,#2b1b6a)",
];

// Instagram-style audio attribution shown on reels
const AUDIO = [
  "Sunset Lover · instrumental",
  "Aaj ki raat · remix",
  "Chai time lo-fi",
  "Dhol bass · trending",
  "Midnight drive · synth",
  "Ghar wali beat",
  "Monsoon mood · acoustic",
  "Reel special · hot track",
];

// A local photo comment (file lives in ./uploads, served by /api/media in dev)
const PHOTO_COMMENT = "/api/media/1766000000000-pixora-f01e46fbd3a59c2bcb49f317dfc09297.jpg";

let seedState = 11;
const rnd = () => (seedState = (seedState * 16807) % 2147483647) / 2147483647;
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const ago = (h: number) => new Date(Date.now() - h * 36e5);

async function run() {
  // Demo fixtures are opt-in. Production must never seed by default.
  if (process.env.ENABLE_DEMO_SEED !== "true") return;
  const hash = hashPw(DEMO_PASSWORD);

  await db.transaction(async (tx) => {
    // Serialize seed attempts across separate Worker isolates, then re-check
    // inside the same transaction so simultaneous cold starts cannot collide.
    await tx.execute(sql`select pg_advisory_xact_lock(20261217)`);
    const existing = await tx.execute(sql`select count(*)::int as n from users`);
    if ((existing.rows[0] as any).n > 0) return;
    const ids = (
      await tx
        .insert(users)
        .values(
          U.map((x, i) => ({
            username: x.u,
            name: x.n,
            passwordHash: hash,
            bio: x.bio,
            website: x.web ?? "",
            avatarUrl: x.av,
            isVerified: !!x.v,
            isDemo: i > 0,
            createdAt: ago(300 - i * 10),
          })),
        )
        .returning({ id: users.id })
    ).map((x) => x.id);
    const id = (i: number) => ids[i];

    // follows
    const f = new Set<string>();
    const addF = (a: number, b: number) => a !== b && f.add(`${a}:${b}`);
    [1, 2, 3, 4, 5, 7, 9].forEach((b) => addF(0, b));
    [1, 2, 3, 6].forEach((a) => addF(a, 0));
    for (let a = 1; a < U.length; a++) for (let b = 1; b < U.length; b++) if (a !== b && rnd() < 0.45) addF(a, b);
    await tx.insert(follows).values(
      [...f].map((k) => {
        const [a, b] = k.split(":").map(Number);
        return { followerId: id(a), followingId: id(b), status: "accepted", createdAt: ago(100 + rnd() * 100) };
      }),
    );

    // posts
    const postIds: number[] = [];
    const postUsers: number[] = [];
    const postTimes: number[] = [];
    const demoPostIds: number[] = [];
    const all = [
      ...POSTS.map((p) => ({ u: p[0], media: p[1].map((url) => ({ url, type: "image" })), cap: p[2], loc: p[3], h: p[4], kind: "post", audio: "" })),
      ...CLIPPOSTS.map((p) => ({ u: p[0], media: [{ url: CLIPS[p[1]], type: "video" }], cap: p[2], loc: p[3], h: p[4], kind: "reel", audio: AUDIO[p[1] % AUDIO.length] })),
    ];
    all.sort((a, b) => b.h - a.h); // oldest first so ids grow with time
    for (const p of all) {
      const [row] = await tx
        .insert(posts)
        .values({
          userId: id(p.u),
          kind: p.kind,
          caption: p.cap,
          location: p.loc,
          filter: p.kind === "post" && rnd() < 0.2 ? pick(["glow", "warm", "fade"]) : "none",
          metadata: p.kind === "reel" ? { audioLabel: p.audio } : {},
          createdAt: ago(p.h),
        })
        .returning({ id: posts.id });
      await tx.insert(postMedia).values(p.media.map((m, i) => ({ postId: row.id, url: m.url, type: m.type, position: i })));
      postIds.push(row.id);
      postUsers.push(p.u);
      postTimes.push(p.h);
      if (p.u === 0) demoPostIds.push(row.id);
    }

    /* --- Instagram feature demos: pins, limited comments --- */
    // Pin two of the demo account's posts to the top of their profile grid.
    if (demoPostIds.length >= 2) {
      await tx.execute(sql`update posts set is_pinned=true where id in (${demoPostIds[0]}, ${demoPostIds[1]})`);
    }
    // One post limits comments to the author's follow circle (shows the notice).
    const firstPostOf = (u: number) => postIds[postUsers.indexOf(u)];
    await tx.execute(sql`update posts set comments_limited=true where id=${firstPostOf(2)}`);

    // likes + comments
    const likeRows: { userId: number; postId: number; createdAt: Date }[] = [];
    const commentRows: { postId: number; userId: number; parentId: number | null; body: string; createdAt: Date }[] = [];
    postIds.forEach((pidv, i) => {
      for (let u = 0; u < U.length; u++) if (u !== postUsers[i] && rnd() < 0.42) likeRows.push({ userId: id(u), postId: pidv, createdAt: ago(postTimes[i] - 0.2) });
      const n = Math.floor(rnd() * 4);
      for (let k = 0; k < n; k++) {
        const cu = Math.floor(rnd() * U.length);
        commentRows.push({ postId: pidv, userId: id(cu), parentId: null, body: pick(COMMENTS), createdAt: ago(Math.max(0.1, postTimes[i] - 0.5 - k)) });
      }
    });
    await tx.insert(likes).values(likeRows);
    const cIns = await tx.insert(comments).values(commentRows).returning({ id: comments.id, postId: comments.postId, userId: comments.userId });
    // a few replies from the post owner
    const replies = cIns.slice(0, 14).map((c) => {
      const pi = postIds.indexOf(c.postId);
      return { postId: c.postId, userId: id(postUsers[pi]), parentId: c.id, body: pick(["Thanks yaar!", "Haha shukriya", "Pakka chalenge", "Aap log best ho"]), createdAt: ago(0.05) };
    });
    await tx.insert(comments).values(replies);
    // Instagram-style photo comment on the demo account's food post, marked as edited.
    const [photoRow] = await tx
      .insert(comments)
      .values([
        { postId: postIds[0], userId: id(7), parentId: null, body: "Recipe drop karo na, bahut achhi lag rahi hai 😍", mediaUrl: PHOTO_COMMENT, createdAt: ago(65) },
      ])
      .returning({ id: comments.id });
    await tx.execute(sql`update comments set edited_at = created_at + interval '5 minutes' where id=${photoRow.id}`);
    await tx.insert(saves).values([postIds[1], postIds[4], postIds[16]].map((p) => ({ userId: id(0), postId: p })));

    // stories (vibes)
    const mkStory = (u: number, url: string | null, text: string, bg: string, h: number, expired = false) => ({
      userId: id(u),
      url: url ?? "",
      type: url ? "image" : "text",
      text,
      bg,
      createdAt: ago(h),
      expiresAt: new Date(Date.now() - h * 36e5 + (expired ? 24 : 24) * 36e5),
    });
    const sRows = await tx
      .insert(stories)
      .values([
        mkStory(1, px(TRAVEL[3], 720, 1280), "", "", 2),
        mkStory(1, px(TRAVEL[5], 720, 1280), "Aaj ka view", "", 5),
        mkStory(1, null, "Aaj ka mood: chai + baarish", GRAD[4], 6),
        mkStory(2, px(CITY[2], 720, 1280), "", "", 3),
        mkStory(2, px(CITY[7], 720, 1280), "Raat ki sair", "", 9),
        mkStory(3, px(TRAVEL[2], 720, 1280), "Chalo nikalte hain", "", 1),
        mkStory(5, null, "Naya design drop kal! Ready ho jao", GRAD[1], 4),
        mkStory(7, px(FOOD[5], 720, 1280), "Gappe time", "", 2),
        mkStory(7, px(FOOD[8], 720, 1280), "", "", 8),
        mkStory(9, px(SELF[1], 720, 1280), "Practice done", "", 7),
      ])
      .returning({ id: stories.id });
    void sRows;
    const old = await tx
      .insert(stories)
      .values([
        mkStory(1, px(TRAVEL[1], 720, 1280), "", "", 96),
        mkStory(1, px(TRAVEL[4], 720, 1280), "Upar se", "", 98),
        mkStory(1, px(TRAVEL[6], 720, 1280), "", "", 100),
        mkStory(7, px(FOOD[1], 720, 1280), "", "", 120),
        mkStory(7, px(FOOD[3], 720, 1280), "", "", 121),
      ])
      .returning({ id: stories.id, url: stories.url });
    const hs = await tx
      .insert(highlights)
      .values([
        { userId: id(1), title: "Trips", coverUrl: old[0].url },
        { userId: id(7), title: "Khana", coverUrl: old[3].url },
      ])
      .returning({ id: highlights.id });
    await tx.insert(highlightStories).values([
      ...old.slice(0, 3).map((s) => ({ highlightId: hs[0].id, storyId: s.id })),
      ...old.slice(3).map((s) => ({ highlightId: hs[1].id, storyId: s.id })),
    ]);
    await tx.insert(storyViews).values([{ storyId: sRows[3].id, userId: id(1), liked: false }]);

    // notifications for demo
    await tx.insert(notifications).values([
      { userId: id(0), actorId: id(1), type: "like", postId: postIds[0], createdAt: ago(1.2) },
      { userId: id(0), actorId: id(2), type: "like", postId: postIds[0], createdAt: ago(1.5) },
      { userId: id(0), actorId: id(3), type: "comment", postId: postIds[0], text: "Chai ki toh baat hi alag hai", createdAt: ago(2) },
      { userId: id(0), actorId: id(5), type: "follow", createdAt: ago(3) },
      { userId: id(0), actorId: id(4), type: "mention", postId: postIds[5], text: "@demo dekh ye jagah! Next trip yahin", createdAt: ago(5) },
      { userId: id(0), actorId: id(7), type: "like", postId: postIds[24], createdAt: ago(22), read: true },
      { userId: id(0), actorId: id(9), type: "follow", createdAt: ago(30), read: true },
    ]);

    // chats
    const pair = (a: number, b: number) => (id(a) < id(b) ? { userA: id(a), userB: id(b) } : { userA: id(b), userB: id(a) });
    const cv = await tx.insert(conversations).values([pair(0, 1), pair(0, 2), pair(0, 3)]).returning({ id: conversations.id });
    const m = (c: number, from: number, body: string, h: number, read = true) => ({
      conversationId: cv[c].id,
      senderId: id(from),
      body,
      readAt: read ? ago(h - 0.01) : null,
      createdAt: ago(h),
    });
    await tx.insert(messages).values([
      m(0, 1, "Heyy! Tera pehla post dekha, chai wali pic mast thi", 5),
      m(0, 0, "Thanks yaar! Tere trips ke saamne kuch nahi", 4.9),
      m(0, 1, "Haha, next trip saath chalte hain?", 4.8),
      m(0, 0, "Pakka! Kahan ka plan hai?", 4.7),
      m(0, 1, "Himachal? Ya phir Ladakh", 0.6, false),
      m(0, 1, "Soch ke bata dena", 0.5, false),
      m(1, 2, "Bhai night shots kaise leta hai tu?", 9),
      m(1, 0, "Tripod + patience", 8.8),
      m(1, 2, "Sahi hai, kabhi sikha dena", 8.5),
      m(2, 3, "Kal bike ride pe chalega?", 2, false),
    ]);
  });
}

// Tables and columns added after the first deploy are created on demand, so the app
// works against an existing database without a manual migration step.
async function ensureSchema() {
  await db.execute(sql`alter table users add column if not exists settings jsonb not null default '{}'::jsonb`);
  await db.execute(sql`create table if not exists mutes (
    user_id integer not null references users(id) on delete cascade,
    muted_id integer not null references users(id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (user_id, muted_id)
  )`);
  await db.execute(sql`create table if not exists favorites (
    user_id integer not null references users(id) on delete cascade,
    favorite_id integer not null references users(id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (user_id, favorite_id)
  )`);
  await db.execute(sql`create table if not exists saved_audios (
    user_id integer not null references users(id) on delete cascade,
    audio_key text not null,
    created_at timestamptz not null default now(),
    primary key (user_id, audio_key)
  )`);
  await db.execute(sql`create index if not exists saved_audios_user_created_idx on saved_audios(user_id, created_at desc)`);
  await db.execute(sql`create table if not exists not_interested_posts (
    user_id integer not null references users(id) on delete cascade,
    post_id integer not null references posts(id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (user_id, post_id)
  )`);
  await db.execute(sql`create index if not exists not_interested_posts_user_created_idx on not_interested_posts(user_id, created_at desc)`);
}

export function ensureSeed(): Promise<void> {
  const g = globalThis as any;
  if (!g.__gsSeed) {
    g.__gsSeed = (async () => {
      await ensureSchema();
      await run();
    })().catch((e) => {
      g.__gsSeed = null;
      throw e;
    });
  }
  return g.__gsSeed;
}
