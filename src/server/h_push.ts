import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { pushSubscriptions } from "@/db/schema";
import { HttpError } from "./q";
import { route } from "./registry";

route("GET", "/push/vapid-public-key", async () => {
  const publicKey = process.env.WEB_PUSH_VAPID_PUBLIC_KEY || "";
  return { publicKey };
});

route("POST", "/push/subscriptions", async (c) => {
  const value = c.body as {
    endpoint?: unknown;
    keys?: { p256dh?: unknown; auth?: unknown };
  };
  const endpoint = typeof value.endpoint === "string" ? value.endpoint.trim() : "";
  const p256dh = typeof value.keys?.p256dh === "string" ? value.keys.p256dh : "";
  const auth = typeof value.keys?.auth === "string" ? value.keys.auth : "";
  let parsed: URL;
  try { parsed = new URL(endpoint); }
  catch { throw new HttpError(400, "Invalid push subscription endpoint."); }
  const host = parsed.hostname.toLowerCase();
  const allowedPushHost =
    host === "fcm.googleapis.com" ||
    host === "push.services.mozilla.com" ||
    host.endsWith(".push.services.mozilla.com") ||
    host === "web.push.apple.com" ||
    host.endsWith(".push.apple.com") ||
    host.endsWith(".notify.windows.com");
  if (parsed.protocol !== "https:" || !parsed.hostname || endpoint.length > 2048 ||
      parsed.username || parsed.password || !allowedPushHost) {
    throw new HttpError(400, "Unsupported push service endpoint.");
  }
  if (!/^[A-Za-z0-9_-]{80,100}$/.test(p256dh) || !/^[A-Za-z0-9_-]{16,32}$/.test(auth)) {
    throw new HttpError(400, "Invalid push subscription keys.");
  }
  await db.execute(sql`
    insert into push_subscriptions (user_id,endpoint,p256dh,auth)
    values (${c.me.id},${endpoint},${p256dh},${auth})
    on conflict (endpoint) do update
      set user_id=excluded.user_id,p256dh=excluded.p256dh,auth=excluded.auth,created_at=now()
  `);
  return { ok: true };
});

route("DELETE", "/push/subscriptions", async (c) => {
  const endpoint = typeof c.body.endpoint === "string" ? c.body.endpoint.trim() : "";
  if (!endpoint) throw new HttpError(400, "Push endpoint is required.");
  await db.delete(pushSubscriptions).where(and(
    eq(pushSubscriptions.userId, c.me.id),
    eq(pushSubscriptions.endpoint, endpoint),
  ));
  return { ok: true };
});
