import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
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
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return Response.json({ error: "File nahi mili" }, { status: 400 });
  const ext = EXT[file.type];
  if (!ext) return Response.json({ error: "Sirf photo ya video upload ho sakta hai" }, { status: 400 });
  if (file.size > 80 * 1024 * 1024) return Response.json({ error: "File 80MB se choti honi chahiye" }, { status: 413 });
  const dir = path.join(process.cwd(), "uploads");
  await mkdir(dir, { recursive: true });
  const name = `${Date.now().toString(36)}-${randomBytes(6).toString("hex")}.${ext}`;
  await writeFile(path.join(dir, name), Buffer.from(await file.arrayBuffer()));
  return Response.json({ url: `/api/media/${name}`, type: file.type.startsWith("video") ? "video" : "image" });
}
