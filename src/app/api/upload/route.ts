export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  const supabaseUrl = process.env.SUPABASE_URL;
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !publishableKey) {
    return Response.json({ error: "Media service is not configured" }, { status: 503 });
  }

  const cookie = req.headers.get("cookie");
  if (!cookie?.includes("sid=")) return Response.json({ error: "Please sign in first." }, { status: 401 });

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ error: "Invalid upload form" }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof File)) return Response.json({ error: "No file was provided." }, { status: 400 });
  if (file.size <= 0 || file.size > 50 * 1024 * 1024) {
    return Response.json({ error: "File must be 50 MB or smaller." }, { status: 413 });
  }

  const response = await fetch(`${supabaseUrl.replace(/\/$/, "")}/functions/v1/pixora-media`, {
    method: "POST",
    headers: {
      apikey: publishableKey,
      cookie,
    },
    body: form,
    cache: "no-store",
  });

  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    return Response.json(
      { error: typeof result.error === "string" ? result.error : "Upload failed" },
      { status: response.status },
    );
  }

  if (typeof result.file !== "string") return Response.json({ error: "Invalid media response" }, { status: 502 });
  return Response.json({
    url: `/api/media/${result.file}`,
    type: result.type === "video" ? "video" : result.type === "audio" ? "audio" : "image",
  });
}
