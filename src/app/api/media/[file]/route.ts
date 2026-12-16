import { open, stat } from "node:fs/promises";
import path from "node:path";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
};

export async function GET(req: Request, ctx: { params: Promise<{ file: string }> }) {
  const { file } = await ctx.params;
  if (!/^[\w-]+\.[a-z0-9]+$/i.test(file)) return new Response("Not found", { status: 404 });
  const full = path.join(process.cwd(), "uploads", file);
  let size = 0;
  try {
    size = (await stat(full)).size;
  } catch {
    return new Response("Not found", { status: 404 });
  }
  const type = TYPES[file.split(".").pop()!.toLowerCase()] || "application/octet-stream";
  const headers: Record<string, string> = {
    "Content-Type": type,
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=31536000, immutable",
  };
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.get("range") || "");
  const fh = await open(full, "r");
  try {
    let start = 0;
    let end = size - 1;
    let status = 200;
    if (range && (range[1] || range[2])) {
      if (range[1]) {
        start = parseInt(range[1], 10);
        if (range[2]) end = Math.min(parseInt(range[2], 10), size - 1);
      } else {
        start = Math.max(0, size - parseInt(range[2], 10));
      }
      if (start > end || start >= size) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
      status = 206;
      headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
    }
    const len = end - start + 1;
    const buf = Buffer.alloc(len);
    await fh.read(buf, 0, len, start);
    headers["Content-Length"] = String(len);
    return new Response(new Uint8Array(buf), { status, headers });
  } finally {
    await fh.close();
  }
}
