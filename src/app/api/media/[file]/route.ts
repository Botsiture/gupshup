export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ file: string }> }) {
  const { file } = await ctx.params;
  if (!/^[0-9]+-[a-z0-9]+-[a-f0-9]{32}\.[a-z0-9]+$/i.test(file)) {
    return new Response("Not found", { status: 404 });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  const cookie = req.headers.get("cookie");
  if (!supabaseUrl || !publishableKey) return new Response("Media service unavailable", { status: 503 });
  if (!cookie?.includes("sid=")) return new Response("Unauthorized", { status: 401 });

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
