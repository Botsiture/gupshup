import { randomBytes } from "node:crypto";
import { getViewer } from "@/server/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
};

export async function POST(req: Request) {
  const me = await getViewer();
  if (!me) return Response.json({ error: "Pehle login karo" }, { status: 401 });

  const supabaseUrl = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!supabaseUrl || !secretKey) {
    return Response.json({ error: "Media storage is not configured" }, { status: 503 });
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ error: "Invalid upload form" }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof File)) return Response.json({ error: "File nahi mili" }, { status: 400 });
  const ext = EXT[file.type];
  if (!ext) return Response.json({ error: "Unsupported photo/video format" }, { status: 400 });
  if (file.size <= 0 || file.size > 50 * 1024 * 1024) {
    return Response.json({ error: "File 50MB se choti honi chahiye" }, { status: 413 });
  }

  const name = `${me.id}-${Date.now().toString(36)}-${randomBytes(12).toString("hex")}.${ext}`;
  const endpoint = `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/pixora-media/${name}`;
  const result = await fetch(endpoint, {
    method: "POST",
    headers: {
      apikey: secretKey,
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": file.type,
      "x-upsert": "false",
    },
    body: await file.arrayBuffer(),
    cache: "no-store",
  });

  if (!result.ok) {
    const detail = await result.text().catch(() => "");
    console.error("Pixora storage upload failed", result.status, detail.slice(0, 300));
    return Response.json({ error: "Upload failed. Please try again." }, { status: 502 });
  }

  return Response.json({
    url: `/api/media/${name}`,
    type: file.type.startsWith("video/") ? "video" : "image",
  });
}
