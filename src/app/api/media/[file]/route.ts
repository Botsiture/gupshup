import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  m4a: "audio/mp4",
  mp3: "audio/mpeg",
};

export async function GET(req: Request, ctx: { params: Promise<{ file: string }> }) {
  const { file } = await ctx.params;
  if (!/^[0-9]+-[a-z0-9]+-[a-f0-9]{32}\.[a-z0-9]+$/i.test(file)) {
    return new Response("Not found", { status: 404 });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  const cookie = req.headers.get("cookie");
  if (!cookie?.includes("sid=")) return new Response("Unauthorized", { status: 401 });

  // Local development fallback: serve files stored in ./uploads by the upload route.
  if (!supabaseUrl || !publishableKey) {
    const filePath = path.join(process.cwd(), "uploads", file);
    let size: number;
    try {
      size = (await stat(filePath)).size;
    } catch {
      return new Response("Not found", { status: 404 });
    }
    const type = TYPES[file.split(".").pop()?.toLowerCase() ?? ""] || "application/octet-stream";
    const headers: Record<string, string> = {
      "content-type": type,
      "content-length": String(size),
      "accept-ranges": "bytes",
      "cache-control": "private, max-age=3600",
      "x-content-type-options": "nosniff",
    };
    const range = req.headers.get("range");
    const m = range && /^bytes=(\d*)-(\d*)$/.exec(range);
    if (m && (m[1] || m[2])) {
      const start = m[1] ? Number(m[1]) : 0;
      const end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
      if (start > end || start >= size) {
        return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
      }
      headers["content-range"] = `bytes ${start}-${end}/${size}`;
      headers["content-length"] = String(end - start + 1);
      const stream = createReadStream(filePath, { start, end });
      return new Response(stream as unknown as ReadableStream, { status: 206, headers });
    }
    const stream = createReadStream(filePath);
    return new Response(stream as unknown as ReadableStream, { status: 200, headers });
  }

  const headers = new Headers({ apikey: publishableKey, cookie });
  const range = req.headers.get("range");
  if (range) headers.set("range", range);

  const upstream = await fetch(
    `${supabaseUrl.replace(/\/$/, "")}/functions/v1/pixora-media?file=${encodeURIComponent(file)}`,
    { headers, cache: "no-store" },
  );

  const responseHeaders = new Headers();
  for (const key of ["content-type", "content-length", "content-range", "accept-ranges", "cache-control", "etag", "last-modified", "x-content-type-options"]) {
    const value = upstream.headers.get(key);
    if (value) responseHeaders.set(key, value);
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  });
}
