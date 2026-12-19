import { cookies } from "next/headers";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { and, eq, gt, sql } from "drizzle-orm";
import { db } from "@/db";
import { sessions, users } from "@/db/schema";

export type Me = typeof users.$inferSelect;

export function hashPw(pw: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(pw, salt, 32).toString("hex")}`;
}

export function checkPw(pw: string, stored: string) {
  const [salt, h] = stored.split(":");
  if (!salt || !h) return false;
  const a = Buffer.from(h, "hex");
  const b = scryptSync(pw, salt, 32);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function startSession(userId: number) {
  const token = randomBytes(32).toString("hex");
  await db.insert(sessions).values({ token, userId, expiresAt: new Date(Date.now() + 30 * 864e5) });
  (await cookies()).set("sid", token, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 30 * 86400 });
}

export async function endSession() {
  const c = await cookies();
  const t = c.get("sid")?.value;
  if (t) await db.delete(sessions).where(eq(sessions.token, t));
  c.delete("sid");
}

export async function getViewer(): Promise<Me | null> {
  const t = (await cookies()).get("sid")?.value;
  if (!t) return null;
  const r = await db
    .select({ u: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.token, t), gt(sessions.expiresAt, new Date()), sql`random() >= 0`))
    .limit(1);
  return r[0]?.u ?? null;
}
