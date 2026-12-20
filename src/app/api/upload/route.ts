import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const UPLOAD_DIR = path.join(process.cwd(), "uploads");

export async function POST(req: Request) {
  const supabaseUrl = process.env.SUPABASE_URL;
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;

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

  // Local development fallback (README: ./uploads is for development only).
  // Filenames follow the /api/media/[file] pattern: {ts}-{slug}-{md5hex32}.{ext}
  if (!supabaseUrl || !publishableKey) {
    const cookie = req.headers.get("cookie");
    if (!cookie?.includes("sid=")) return Response.json({ error: "Please sign in first." }, { status: 401 });
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) || "jpg";
    const bytes = Buffer.from(await file.arrayBuffer());
    const digest = createHash("md5").update(bytes).digest("hex");
    const name = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}-${digest}.${ext}`;
    await mkdir(UPLOAD_DIR, { recursive: true });
    await writeFile(path.join(UPLOAD_DIR, name), bytes);
    return Response.json({
      url: `/api/media/${name}`,
      type: file.type.startsWith("video") ? "video" : file.type === "audio" ? "audio" : "image",
    });
  }

  const cookie = req.headers.get("cookie");
  if (!cookie?.includes("sid=")) return Response.json({ error: "Please sign in first." }, { status: 401 });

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
