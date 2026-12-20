/* Rewrite seeded pexels URLs to locally generated media (sandbox has no external net),
   and give demo users login emails (seed leaves email null -> login form rejects them). */
import { Client } from "pg";

const TRAVEL = new Set([41238365, 41238373, 4777178, 6114008, 28636808, 4791618, 13415498, 41089481, 40216672, 13457599]);
const FOOD = new Set([16308804, 16005658, 16005659, 16005653, 12298301, 38834635, 16005649, 16005654, 2855329, 12436195]);
const CITY = new Set([16408142, 21579377, 16766917, 40293118, 12627513, 19467128, 142851, 18541730, 17673997, 19995583]);
const SELF = new Set([16160801, 36586364, 34081654, 27544052, 16160855, 16160859, 16160871, 16160952, 977418]);
const VIDS = [7624175, 7218144, 4599003, 8366022, 6174521, 8688888, 8688882, 7804385];

const map = (url) => {
  if (url.includes("videos.pexels.com")) {
    const id = Number(url.match(/video-files\/(\d+)\//)?.[1] ?? 0);
    const i = Math.max(0, VIDS.indexOf(id));
    return `/local-media/reel${(i % 4) + 1}.mp4`;
  }
  const id = Number(url.match(/photos\/(\d+)\//)?.[1] ?? 0);
  if (TRAVEL.has(id)) return "/local-media/travel.jpg";
  if (FOOD.has(id)) return "/local-media/food.jpg";
  if (CITY.has(id)) return "/local-media/city.jpg";
  if (SELF.has(id)) return `/local-media/avatar${(SELF_LIST.indexOf(id) % 3) + 1}.jpg`;
  return "/local-media/chai.jpg";
};
const SELF_LIST = [...SELF];

const c = new Client({ connectionString: "postgresql://postgres:postgres@127.0.0.1:5432/pixora" });
await c.connect();
const before = await c.query("select url from post_media union select avatar_url from users where avatar_url is not null union select url from stories where url <> '' union select cover_url from highlights where cover_url is not null");
const urls = [...new Set(before.rows.map((r) => r.url))].filter((u) => u.includes("pexels.com"));
console.log("distinct pexels urls:", urls.length);

for (const u of urls) console.log(u.slice(0, 70), "->", map(u));

let n = 0;
for (const u of urls) {
  const m = map(u);
  n += (await c.query("update post_media set url=$1 where url=$2", [m, u])).rowCount;
  n += (await c.query("update users set avatar_url=$1 where avatar_url=$2", [m, u])).rowCount;
  n += (await c.query("update stories set url=$1 where url=$2", [m, u])).rowCount;
  n += (await c.query("update highlights set cover_url=$1 where cover_url=$2", [m, u])).rowCount;
}
console.log("rows updated:", n);

const em = await c.query("update users set email = lower(username) || '@pixora.app' where email is null returning username, email");
console.log("emails set:", em.rowCount, em.rows.slice(0, 3));

const left = await c.query("select count(*) n from post_media where url like '%pexels%' or url like '%http%'");
console.log("external urls left:", left.rows[0].n);
await c.end();
