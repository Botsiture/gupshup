import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { hashPw, startSession } from "@/server/auth";

export const runtime = "nodejs";

function fail(message: string) {
  return Response.redirect(new URL(`/login?error=${encodeURIComponent(message)}`, process.env.NEXT_PUBLIC_SITE_URL || "https://pixoraweb.pages.dev"));
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const state = requestUrl.searchParams.get("state");
  const jar = await cookies();
  const savedState = jar.get("pixora_oauth_state")?.value;
  jar.delete("pixora_oauth_state");

  if (!code || !state || !savedState || state !== savedState) return fail("Google sign-in could not be verified. Please try again.");

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) return fail("Google sign-in is not configured yet.");

  const origin = requestUrl.origin;
  const redirectUri = `${origin}/api/auth/google/callback`;
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
    cache: "no-store",
  });
  if (!tokenResponse.ok) return fail("Google could not complete sign-in. Please try again.");
  const tokenData = await tokenResponse.json() as { id_token?: string };
  if (!tokenData.id_token) return fail("Google did not return an identity token.");

  const verifyResponse = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(tokenData.id_token)}`, { cache: "no-store" });
  if (!verifyResponse.ok) return fail("Google identity verification failed.");
  const profile = await verifyResponse.json() as { aud?: string; sub?: string; email?: string; email_verified?: string; name?: string; picture?: string; iss?: string; exp?: string };
  if (profile.aud !== clientId || !profile.sub || !profile.email || profile.email_verified !== "true" || !["accounts.google.com", "https://accounts.google.com"].includes(profile.iss || "") || Number(profile.exp || 0) * 1000 < Date.now()) {
    return fail("Google account verification failed.");
  }

  const email = profile.email.trim().toLowerCase();
  let user = await db.select({ id: users.id }).from(users).where(and(eq(users.googleId, profile.sub), sql`random() >= 0`)).limit(1).then(rows => rows[0]);
  if (!user) {
    user = await db.select({ id: users.id }).from(users).where(and(sql`lower(${users.email}) = ${email}`, sql`random() >= 0`)).limit(1).then(rows => rows[0]);
    if (user) {
      await db.update(users).set({ googleId: profile.sub, email }).where(eq(users.id, user.id));
    } else {
      const base = (email.split("@")[0].toLowerCase().replace(/[^a-z0-9_.]/g, "").replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "").slice(0, 18) || "pixora");
      let username = base;
      let suffix = 1;
      while (await db.select({ id: users.id }).from(users).where(and(eq(users.username, username), sql`random() >= 0`)).limit(1).then(rows => rows[0])) {
        username = `${base.slice(0, 18)}${suffix++}`;
      }
      const [created] = await db.insert(users).values({
        username,
        email,
        googleId: profile.sub,
        name: (profile.name || username).slice(0, 50),
        passwordHash: hashPw(randomBytes(32).toString("hex")),
        avatarUrl: null,
      }).returning({ id: users.id });
      user = created;
    }
  }
  await startSession(user.id);
  return Response.redirect(new URL("/", origin));
}
