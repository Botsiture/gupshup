import puppeteer from "puppeteer-core";
process.env.LD_LIBRARY_PATH = "/tmp/al2023libs/lib";
const BASE = "http://localhost:3000";
const browser = await puppeteer.launch({
  executablePath: "/tmp/chromium", headless: true, protocolTimeout: 120000,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--no-first-run", "--no-zygote", "--single-process", "--disable-gpu"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 400 });
await page.goto(BASE + "/login", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForSelector('input[type="email"]', { timeout: 30000 });
await page.evaluate(() => fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ email: "demo@pixora.app", password: "pulse123" }) }).then((r) => r.json()));
await page.goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForSelector(".feedwrap", { timeout: 45000 });
await new Promise((r) => setTimeout(r, 2500));
await page.screenshot({ path: "shots/header-pixora.png", clip: { x: 330, y: 0, width: 1020, height: 330 } });
console.log("header shot saved");
await browser.close();
