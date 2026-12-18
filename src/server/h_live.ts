/* eslint-disable @typescript-eslint/no-explicit-any */
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { liveRooms, liveSignals } from "@/db/schema";
import { HttpError, q, q1, visible } from "./q";
import { route } from "./registry";

route("POST", "/live", async (c) => {
  const active = await q1(sql`select id from live_rooms where host_id=${c.me.id} and status='live' order by id desc limit 1`);
  if (active) throw new HttpError(409, "You already have a live session open.");
  const title = String(c.body.title || "").trim().slice(0, 100);
  const room = await db.insert(liveRooms).values({ hostId: c.me.id, title, status: "live" }).returning({ id: liveRooms.id });
  return { id: room[0].id };
});

route("GET", "/live/:id", async (c) => {
  const id = Number(c.params.id);
  const room = await q1(sql`
    select lr.id, lr.host_id as "hostId", lr.title, lr.status, lr.created_at as "createdAt",
      u.username, u.name, u.avatar_url as "avatarUrl", u.is_verified as verified
    from live_rooms lr join users u on u.id=lr.host_id
    where lr.id=${id} and ${visible(c.me.id)}
  `);
  if (!room) throw new HttpError(404, "Live session not found.");
  const count = await q1(sql`
    select count(distinct sender_id)::int as n
    from live_signals
    where room_id=${id} and recipient_id=${room.hostId} and kind='offer'
  `);
  return { room, viewerCount: count?.n ?? 0 };
});

route("GET", "/live/:id/signals", async (c) => {
  const id = Number(c.params.id);
  const room = await q1(sql`select id, host_id as "hostId", status from live_rooms where id=${id}`);
  if (!room) throw new HttpError(404, "Live session not found.");
  const isHost = room.hostId === c.me.id;
  if (!isHost) {
    const joined = await q1(sql`select id from live_signals where room_id=${id} and sender_id=${c.me.id} and recipient_id=${room.hostId} and kind='offer' limit 1`);
    if (!joined && room.status === "live") throw new HttpError(403, "Join this live session first.");
  }
  const rawAfter = Number(c.query.get("after") || 0);
  const after = Number.isSafeInteger(rawAfter) && rawAfter >= 0 ? rawAfter : 0;
  const signals = await q(sql`
    select id, sender_id as "senderId", recipient_id as "recipientId", kind, payload
    from live_signals
    where room_id=${id} and recipient_id=${c.me.id} and id>${after}
    order by id asc limit 100
  `);
  const count = isHost
    ? await q1(sql`select count(distinct sender_id)::int as n from live_signals where room_id=${id} and recipient_id=${room.hostId} and kind='offer'`)
    : null;
  return { status: room.status, signals, viewerCount: count?.n ?? undefined };
});

route("POST", "/live/:id/signals", async (c) => {
  const id = Number(c.params.id);
  const room = await q1(sql`select id, host_id as "hostId", status from live_rooms where id=${id}`);
  if (!room || room.status !== "live") throw new HttpError(404, "This live session has ended.");
  const recipientId = Number(c.body.recipientId);
  if (!Number.isSafeInteger(recipientId) || recipientId <= 0) throw new HttpError(400, "Invalid live recipient.");
  const kind = ["offer", "answer", "ice"].includes(c.body.kind) ? c.body.kind : "";
  if (!kind) throw new HttpError(400, "Invalid live signal.");
  if (c.me.id === room.hostId) {
    const viewer = await q1(sql`select id from live_signals where room_id=${id} and sender_id=${recipientId} and recipient_id=${room.hostId} and kind='offer' limit 1`);
    if (!viewer) throw new HttpError(403, "This viewer has not joined the live.");
  } else if (recipientId !== room.hostId) {
    throw new HttpError(403, "Viewers can only signal the live host.");
  }
  const payload = JSON.stringify(c.body.payload ?? {});
  if (payload.length > 50000) throw new HttpError(413, "Live signal is too large.");
  await db.insert(liveSignals).values({ roomId: id, senderId: c.me.id, recipientId, kind, payload: JSON.parse(payload) });
  return { ok: true };
});

route("PATCH", "/live/:id", async (c) => {
  const id = Number(c.params.id);
  const room = await q1(sql`select id, host_id as "hostId", status from live_rooms where id=${id}`);
  if (!room || room.hostId !== c.me.id) throw new HttpError(404, "Live session not found.");
  if (room.status !== "ended") {
    await db.update(liveRooms).set({ status: "ended", endedAt: new Date() }).where(sql`id=${id}`);
    await db.delete(liveSignals).where(sql`room_id=${id}`);
  }
  return { ok: true };
});
