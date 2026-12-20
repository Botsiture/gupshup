/* Feature-parity verification shots (new Instagram features). */
import fs from "node:fs";
import path from "node:path";
import puppeteer from "puppeteer-core";

const LIB = "/tmp/al2023libs/lib";
process.env.LD_LIBRARY_PATH = LIB;

const BASE = process.env.SHOT_BASE_URL || "http://localhost:3000";
const OUT = path.resolve("shots");
fs.mkdirSync(OUT, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || "/tmp/chromium",
  headless: true,
  protocolTimeout: 240000,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--no-first-run", "--no-zygote", "--single-process", "--disable-gpu"],
});

const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]);
await page.evaluateOnNewDocument(() => localStorage.setItem("gs:demo", "1"));
const shot = async (name) => { await page.screenshot({ path: path.join(OUT, name + ".png") }); console.log("shot", name); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(sel, timeout = 30000) {
  await page.waitForFunction((s) => !!document.querySelector(s), { timeout }, sel);
}
async function go(url, ready) {
  await page.goto(BASE + url, { waitUntil: "domcontentloaded", timeout: 90000 });
  await waitFor(ready, 60000);
  await sleep(900);
}
async function click(sel) { await page.click(sel); await sleep(500); }
async function apiGet(pathname) {
  return page.evaluate((p) => fetch(p).then((r) => r.json()), pathname);
}

await go("/login", 'input[type="email"]');
await page.type('input[type="email"]', "demo@pixora.app");
await page.type('input[type="password"]', "pulse123");
await page.click('form.auth-form button[type="submit"], form.auth-form .btn');
await waitFor(".feedwrap", 30000);
await sleep(2500);

/* 08 — profile of another user: bell + followed-by row + full tabs */
await go("/aisha.explores", ".profile-card");
await sleep(1200);
await shot("08-profile-other");

/* 09 — own profile: pinned badge + saved tab */
await go("/demo", ".profile-card");
await sleep(1000);
await shot("09-profile-pinned");

/* 10 — post detail comments: photo comment, Edited, Author, counts */
const foodPost = await apiGet("/api/users/demo/posts").then((d) => d.items.find((p) => (p.caption || "").includes("khana khata"))?.id);
if (foodPost) {
  await go("/p/" + foodPost, ".post-route");
  await sleep(900);
  await click("button.pd-view-comments");
  await waitFor(".pd-comments", 20000);
  await sleep(900);
  await shot("10-comments-photo-edit");
  await page.keyboard.press("Escape");
  await sleep(600);
}

/* 11 — comments-limited notice */
const limitedPost = await apiGet("/api/users/leo.frames/posts").then((d) => d.items[d.items.length - 1]?.id);
if (limitedPost) {
  await go("/p/" + limitedPost, ".post-route");
  await sleep(700);
  await click("button.pd-view-comments");
  await waitFor(".pd-comments", 20000);
  await sleep(800);
  await shot("11-comments-limited");
  await page.keyboard.press("Escape");
  await sleep(600);
}

/* 12 — comment search active */
await go("/clips", ".clips .clip.active video");
await sleep(1500);
await click("button[aria-label='Comments']");
await waitFor(".pd-clip-comments", 30000);
await sleep(600);
await waitFor(".cm-search input", 5000);
await page.click(".cm-search input");
await page.type(".cm-search input", "the");
await sleep(700);
await shot("12-comment-search");
await page.keyboard.press("Escape"); // may not close if focus in input — use shell close
await sleep(400);
if (await page.$(".pd-comments")) { await page.keyboard.press("Escape"); await sleep(500); }
if (await page.$(".pd-comments")) { await page.evaluate(() => document.querySelector("button[aria-label='Close comments']")?.click()); await sleep(600); }

/* 13 — comment emoji picker */
await go("/clips", ".clips .clip.active video");
await sleep(1200);
await click("button[aria-label='Comments']");
await waitFor(".pd-clip-comments", 30000);
await sleep(500);
await click("button[aria-label='Emoji picker']");
await sleep(600);
await shot("13-comment-emoji");
await page.evaluate(() => document.querySelector("button[aria-label='Close comments']")?.click());
await sleep(500);

/* 14 — feed: repost header + counts + suggested row + switcher (top) */
await go("/", ".feedwrap");
await sleep(1600);
await shot("14-feed-top");

/* 15 — repost action on first card (only if not already reposted) */
const repostBtn = await page.$("button[aria-label='Repost']");
if (repostBtn) {
  const pressed = await repostBtn.evaluate((b) => b.getAttribute("aria-pressed"));
  if (pressed !== "true") {
    await repostBtn.click();
    await sleep(1200);
  }
  await shot("15-repost-toast");
}

/* 16 — share sheet open */
const shareBtn = await page.$("button[aria-label='Share']");
if (shareBtn) {
  await shareBtn.click();
  await sleep(900);
  await shot("16-share-sheet");
  await page.keyboard.press("Escape");
  await sleep(400);
}

/* 17 — add an account to Favorites, then switch feed via header switcher */
await go("/aisha.explores", ".profile-card");
await sleep(800);
await page.evaluate(() => {
  const btn = [...document.querySelectorAll(".profile-card button")].find((b) => b.textContent.trim().startsWith("Following"));
  btn?.click();
});
await waitFor(".profile-follow-menu", 10000);
await sleep(400);
const favState = await page.evaluate(() => document.querySelectorAll(".profile-follow-menu button")[1]?.textContent || "");
if (!favState.includes("Added")) {
  await page.evaluate(() => document.querySelectorAll(".profile-follow-menu button")[1]?.click()); // Favorites row
  await sleep(900);
}
await page.keyboard.press("Escape");
await sleep(400);
await go("/", ".feedwrap");
await sleep(1400);
const feedBtn = await page.$("button[aria-label='Switch feed']");
if (feedBtn) {
  await feedBtn.click();
  await sleep(500);
  const fav = await page.$(".feed-switch-menu button:nth-child(2)");
  if (fav) { await fav.click(); await sleep(1600); await shot("17-favorites-feed"); }
}

/* 18 — post own comment (proves comment POST + Author badge for viewer) */
if (foodPost) {
  await go("/p/" + foodPost, ".post-route");
  await sleep(700);
  await click("button.pd-view-comments");
  await waitFor(".pd-comments", 20000);
  await sleep(600);
  await page.type('.pd-comments input[placeholder*="Add a comment"]', "Bahut badhiya laga! Next time mujhe bhi bula lena 🔥");
  await sleep(300);
  await page.evaluate(() => {
    const form = document.querySelector(".pd-comments form.cmtbox");
    form?.querySelector("button.link")?.click();
  });
  await sleep(1500);
  await shot("18-own-comment-author");
}

/* 19 — share count: open share sheet, copy link, verify count on feed card */
try {
  await browser.defaultBrowserContext().overridePermissions(BASE, ["clipboard-read", "clipboard-write"]);
} catch {}
await go("/", ".feedwrap");
await sleep(1400);
const shareBtn2 = await page.$("button[aria-label='Share']");
if (shareBtn2) {
  await shareBtn2.click();
  await sleep(900);
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll("button")].find((b) => b.textContent.includes("Link copy"));
    btn?.click();
  });
  await sleep(900);
  await page.keyboard.press("Escape");
  await sleep(700);
  await shot("19-share-count");
}

await browser.close();
console.log("feature shots done");
