import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import AdmZip from "adm-zip";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/* Project ka source ZIP — phone/laptop se seedha download kar sako.
   node_modules, .next, uploads, .env waghera kabhi include nahi hote. */
const ROOTS = ["src", ".github"];
const FILES = [
  "README.md",
  "package.json",
  "package-lock.json",
  "tsconfig.json",
  "next.config.ts",
  "postcss.config.mjs",
  "eslint.config.mjs",
  "drizzle.config.json",
  ".gitignore",
  ".env.example",
];
const SKIP = new Set(["node_modules", ".next", ".git", "uploads", "coverage"]);

async function walk(abs: string, rel: string, zip: AdmZip) {
  for (const e of await readdir(abs, { withFileTypes: true })) {
    if (SKIP.has(e.name) || e.name.endsWith(".log") || e.name === "next-env.d.ts") continue;
    const a = path.join(abs, e.name);
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) await walk(a, r, zip);
    else zip.addFile(r, await readFile(a));
  }
}

export async function GET() {
  if (process.env.NODE_ENV === "production") {
    return Response.json({ error: "Download the project source from GitHub", url: "https://github.com/Botsiture/gupshup" }, { status: 410 });
  }
  try {
    const zip = new AdmZip();
    const root = process.cwd();
    for (const f of FILES) {
      try {
        zip.addFile(f, await readFile(path.join(root, f)));
      } catch {
        /* optional file */
      }
    }
    for (const d of ROOTS) await walk(path.join(root, d), d, zip);
    const buf = zip.toBuffer();
    return new Response(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="gupshup-source.zip"',
        "Content-Length": String(buf.length),
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("[source]", e);
    return Response.json({ error: "ZIP nahi ban paya" }, { status: 500 });
  }
}
