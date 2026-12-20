/* Capture demo screenshots of the running Pixora app (mobile-first). */
import chromium from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";
import { mkdir } from "node:fs/promises";

const BASE = "http://localhost:3000";
const OUT = new URL("../shots/", import.meta.url).pathname;
await mkdir(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage"],
  executablePath: await chromium.executablePath(),
  headless: true,
  protocolTimeout: 60000,
  env: { ...process.env, LD_LIBRARY_PATH: "/tmp/al2023libs/lib" },
});
console.log("browser:", await browser.version());

const page = await browser.newPage();
await page.setViewport({ width: 430, height: 932, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
page.on("pageerror", (e) => console.log("pageerror:", e.message.slice(0, 200)));

const shot = async (name) => {
  await page.screenshot({ path: OUT + name });
  console.log("shot:", name);
};

// 1. login screen
await page.goto(BASE + "/login", { waitUntil: "networkidle2", timeout: 60000 });
await sleep(800);
await shot("01-login.png");

// 2. log in as demo
await page.type('input[type="email"]', "demo@pixora.app");
await page.type('input[type="password"]', "pulse123");
await Promise.all([
  page.waitForNavigation({ waitUntil: "networkidle2", timeout: 60000 }),
  page.click('form.auth-form button[type="submit"], form.auth-form .btn'),
]);
await sleep(1500);

// 3. home feed (story tray + first posts)
await page.waitForSelector(".feedwrap", { timeout: 30000 });
await sleep(2500);
await shot("02-home-feed.png");

// 4. scroll to a post with media + actions
await page.evaluate(() => window.scrollBy(0, 900));
await sleep(2000);
await shot("03-home-post.png");

// 5. desktop home (right rail: suggestions + trending)
await page.setViewport({ width: 1280, height: 860, deviceScaleFactor: 1.5, isMobile: false, hasTouch: false });
await page.goto(BASE + "/", { waitUntil: "networkidle2", timeout: 60000 });
await sleep(3000);
await shot("04-home-desktop.png");

// 6. clips / reels feed (back to mobile)
await page.setViewport({ width: 430, height: 932, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.goto(BASE + "/clips", { waitUntil: "networkidle2", timeout: 60000 });
await page.waitForSelector(".clips .clip.active video", { timeout: 30000 });
await page.waitForFunction(() => {
  const v = document.querySelector(".clips .clip.active video");
  return v && v.readyState >= 2;
}, { timeout: 30000 });
await sleep(2500);
await shot("05-clips-feed.png");

// 7. open comments sheet on the reel (clip-comments mode)
await page.click('.clips .clip.active button[aria-label="Comments"]');
await page.waitForFunction(() => {
  const skel = document.querySelector(".cm-skel");
  const input = document.querySelector('input[placeholder="Add a comment…"]');
  return !!input && !skel;
}, { timeout: 30000 });
await sleep(1200);
await shot("06-clip-comments.png");

// 8. double-tap like burst on reel -> back to feed, open post comments
await page.goto(BASE + "/", { waitUntil: "networkidle2", timeout: 60000 });
await sleep(2500);
const commentBtn = await page.waitForSelector('button[aria-label="Comments"]', { timeout: 20000 });
await commentBtn.click();
await page.waitForFunction(() => {
  const skel = document.querySelector(".cm-skel");
  const input = document.querySelector('input[placeholder="Add a comment…"]');
  return !!input && !skel;
}, { timeout: 30000 });
await sleep(1000);
await shot("07-post-comments.png");

await browser.close();
console.log("done ->", OUT);
