import { getViewer } from "@/server/auth";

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
  const me = await getViewer();
  if (!me) return new Response("Unauthorized", { status: 401 });

  const { file } = await ctx.params;
  if (!/^[0-9]+-[a-z0-9]+-[a-f0-9]{24}\.[a-z0-9]+$/i.test(file)) {
    return new Response("Not found", { status: 404 });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!supabaseUrl || !secretKey) return new Response("Storage unavailable", { status: 503 });

  const ext = file.split(".").pop()!.toLowerCase();
  const type = TYPES[ext];
  if (!type) return new Response("Not found", { status: 404 });

  const headers = new Headers({
    apikey: secretKey,
    Authorization: `Bearer ${secretKey}`,
  });
  const range = req.headers.get("range");
  if (range) headers.set("Range", range);

  const upstream = await fetch(
    `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/authenticated/pixora-media/${file}`,
    { headers, cache: "no-store" },
  );

  if (!upstream.ok || !upstream.body) {
    return new Response(upstream.status === 404 ? "Not found" : "Media unavailable", {
      status: upstream.status === 404 ? 404 : 502,
    });
  }

  const responseHeaders = new Headers({
    "Content-Type": upstream.headers.get("content-type") || type,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Accept-Ranges": "bytes",
  });
  for (const key of ["content-length", "content-range", "etag", "last-modified"]) {
    const value = upstream.headers.get(key);
    if (value) responseHeaders.set(key, value);
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  });
}
