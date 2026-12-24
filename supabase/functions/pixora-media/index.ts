/// <reference lib="deno.ns" />

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const secretKeysRaw = Deno.env.get("SUPABASE_SECRET_KEYS");
const secretKey = secretKeysRaw
  ? JSON.parse(secretKeysRaw).default
  : Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
if (typeof secretKey !== "string" || !secretKey) {
  throw new Error("Supabase server API key is missing");
}

// Modern sb_secret keys are opaque API keys, not JWTs. Send them only as
// apikey. Legacy service_role keys are JWTs and also need Authorization.
const adminHeaders: Record<string, string> = { apikey: secretKey };
if (!secretKey.startsWith("sb_secret_")) {
  adminHeaders.Authorization = "Bearer " + secretKey;
}

const allowedTypes: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/aac": "aac",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/ogg": "ogg",
  "audio/webm": "webm",
  "audio/x-m4a": "m4a",
};

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

function cookieValue(cookie: string | null, key: string) {
  for (const part of (cookie || "").split(";")) {
    const [name, ...value] = part.trim().split("=");
    if (name === key) return value.join("=");
  }
  return null;
}

async function rows(table: string, params: Record<string, string>) {
  const url = new URL(`${supabaseUrl}/rest/v1/${table}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const response = await fetch(url, {
    headers: { ...adminHeaders, Accept: "application/json" },
  });
  if (!response.ok) {
    const detail = await response.text();
    console.error("Database lookup failed", table, response.status, detail.slice(0, 300));
    throw new Error(`Database lookup failed: ${response.status}`);
  }
  return await response.json();
}

async function viewer(req: Request) {
  const token = cookieValue(req.headers.get("cookie"), "sid");
  if (!token) return null;
  const sessions = await rows("sessions", {
    select: "user_id",
    token: `eq.${token}`,
    expires_at: `gt.${new Date().toISOString()}`,
    limit: "1",
  });
  return sessions[0]?.user_id ? Number(sessions[0].user_id) : null;
}

async function canViewOwner(viewerId: number, ownerId: number) {
  if (viewerId === ownerId) return true;
  const [users, blocks] = await Promise.all([
    rows("users", { select: "is_private", id: `eq.${ownerId}`, limit: "1" }),
    rows("blocks", {
      select: "blocker_id",
      or: `(and(blocker_id.eq.${viewerId},blocked_id.eq.${ownerId}),and(blocker_id.eq.${ownerId},blocked_id.eq.${viewerId}))`,
      limit: "1",
    }),
  ]);
  if (!users.length || blocks.length) return false;
  if (!users[0].is_private) return true;
  const follows = await rows("follows", {
    select: "follower_id",
    follower_id: `eq.${viewerId}`,
    following_id: `eq.${ownerId}`,
    status: "eq.accepted",
    limit: "1",
  });
  return follows.length > 0;
}

async function canReadMedia(viewerId: number, file: string) {
  if (file.startsWith(`${viewerId}-`)) return true;
  const path = `/api/media/${file}`;

  const [avatars, banners, postMedia, postAudio, stories, highlights, messages, groupMessages] = await Promise.all([
    rows("users", { select: "id", avatar_url: `eq.${path}`, limit: "1" }),
    rows("users", { select: "id", banner_url: `eq.${path}`, limit: "10" }),
    rows("post_media", { select: "post_id,posts!inner(user_id)", url: `eq.${path}` }),
    rows("posts", { select: "user_id", "metadata->>audioUrl": `eq.${path}`, limit: "20" }),
    rows("stories", { select: "user_id", url: `eq.${path}`, expires_at: `gt.${new Date().toISOString()}` }),
    rows("highlights", { select: "user_id", cover_url: `eq.${path}` }),
    rows("messages", { select: "conversation_id,conversations!inner(user_a,user_b)", media_url: `eq.${path}` }),
    rows("group_messages", { select: "group_id", media_url: `eq.${path}` }),
  ]);

  // Profile avatars retain their previous visibility. Cover photos follow
  // the account's privacy rules, just like posts and stories.
  if (avatars.length) return true;
  for (const item of banners) {
    if (await canViewOwner(viewerId, Number(item.id))) return true;
  }

  for (const item of postMedia) {
    const ownerId = Number(item.posts?.user_id);
    if (ownerId && await canViewOwner(viewerId, ownerId)) return true;
  }
  for (const item of postAudio) {
    if (await canViewOwner(viewerId, Number(item.user_id))) return true;
  }
  for (const item of stories) {
    if (await canViewOwner(viewerId, Number(item.user_id))) return true;
  }
  for (const item of highlights) {
    if (await canViewOwner(viewerId, Number(item.user_id))) return true;
  }
  for (const item of messages) {
    const conversation = item.conversations;
    if (conversation && (Number(conversation.user_a) === viewerId || Number(conversation.user_b) === viewerId)) return true;
  }

  // Group media is visible only while the viewer is a current member of the
  // group that contains the message. Do not expose it to former members.
  const groupIds = [...new Set(groupMessages
    .map((item: { group_id: number | string }) => Number(item.group_id))
    .filter((id: number) => Number.isSafeInteger(id) && id > 0))];
  if (groupIds.length) {
    const memberships = await rows("group_members", {
      select: "group_id",
      user_id: `eq.${viewerId}`,
      group_id: `in.(${groupIds.join(",")})`,
      limit: "1",
    });
    if (memberships.length) return true;
  }
  return false;
}

Deno.serve(async (req: Request) => {
  try {
    const viewerId = await viewer(req);
    if (!viewerId) return json({ error: "Unauthorized" }, 401);

    if (req.method === "POST") {
      const form = await req.formData();
      const file = form.get("file");
      if (!(file instanceof File)) return json({ error: "File missing" }, 400);
      const ext = allowedTypes[file.type];
      if (!ext) return json({ error: "Unsupported image/video format" }, 400);
      if (file.size <= 0 || file.size > 50 * 1024 * 1024) return json({ error: "File must be 50MB or smaller" }, 413);

      const name = `${viewerId}-${Date.now().toString(36)}-${crypto.randomUUID().replaceAll("-", "")}.${ext}`;
      const stored = await fetch(`${supabaseUrl}/storage/v1/object/pixora-media/${name}`, {
        method: "POST",
        headers: {
          ...adminHeaders,
          "Content-Type": file.type,
          "x-upsert": "false",
        },
        body: file,
      });
      if (!stored.ok) {
        const detail = await stored.text();
        console.error("Storage upload failed", stored.status, detail.slice(0, 250));
        return json({ error: "Upload failed" }, 502);
      }
      return json({ file: name, type: file.type.startsWith("video/") ? "video" : file.type.startsWith("audio/") ? "audio" : "image" });
    }

    if (req.method === "GET") {
      const file = new URL(req.url).searchParams.get("file") || "";
      if (!/^[0-9]+-[a-z0-9]+-[a-f0-9]{32}\.[a-z0-9]+$/i.test(file) || !allowedTypesForExtension(file)) {
        return new Response("Not found", { status: 404 });
      }
      if (!await canReadMedia(viewerId, file)) return new Response("Not found", { status: 404 });

      const headers = new Headers(adminHeaders);
      const range = req.headers.get("range");
      if (range) headers.set("Range", range);
      const media = await fetch(`${supabaseUrl}/storage/v1/object/authenticated/pixora-media/${file}`, {
        headers,
      });
      if (!media.ok || !media.body) return new Response(media.status === 404 ? "Not found" : "Media unavailable", { status: media.status === 404 ? 404 : 502 });

      const responseHeaders = new Headers({
        "Content-Type": media.headers.get("content-type") || "application/octet-stream",
        "Cache-Control": "private, max-age=86400, stale-while-revalidate=604800",
        "X-Content-Type-Options": "nosniff",
        "Accept-Ranges": "bytes",
      });
      for (const key of ["content-length", "content-range", "etag", "last-modified"]) {
        const value = media.headers.get(key);
        if (value) responseHeaders.set(key, value);
      }
      return new Response(media.body, { status: media.status, headers: responseHeaders });
    }

    return json({ error: "Method not allowed" }, 405);
  } catch (error) {
    console.error("pixora-media", error);
    return json({ error: "Media service unavailable" }, 500);
  }
});

function allowedTypesForExtension(file: string) {
  const ext = file.split(".").pop()?.toLowerCase();
  return !!ext && Object.values(allowedTypes).includes(ext);
}
