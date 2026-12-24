import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { pushSubscriptions } from "@/db/schema";

type SubscriptionRow = {
  id: number;
  endpoint: string;
  p256dh: string;
  auth: string;
};

const encoder = new TextEncoder();

// Copy typed-array views into a concrete ArrayBuffer. This avoids SharedArrayBuffer
// ambiguity in WebCrypto and Fetch typings while preserving the exact bytes.
function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

const concat = (...parts: Uint8Array[]) => {
  const size = parts.reduce((sum, part) => sum + part.byteLength, 0);
  const out = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
};

function b64url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function fromB64url(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - (normalized.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function hmac(keyBytes: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", toArrayBuffer(keyBytes), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, toArrayBuffer(data)));
}

async function hkdfExpand(prk: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const out = new Uint8Array(length);
  let previous: Uint8Array<ArrayBufferLike> = new Uint8Array(0);
  let offset = 0;
  let counter = 1;
  while (offset < length) {
    previous = await hmac(prk, concat(previous, info, new Uint8Array([counter])));
    const take = Math.min(previous.length, length - offset);
    out.set(previous.subarray(0, take), offset);
    offset += take;
    counter += 1;
  }
  return out;
}

async function createVapidToken(endpoint: string): Promise<string> {
  const privateJwk = process.env.WEB_PUSH_VAPID_PRIVATE_JWK;
  const publicKey = process.env.WEB_PUSH_VAPID_PUBLIC_KEY;
  if (!privateJwk || !publicKey) throw new Error("Web Push VAPID keys are not configured.");
  const aud = new URL(endpoint).origin;
  const head = b64url(encoder.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64url(encoder.encode(JSON.stringify({
    aud,
    exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
    sub: process.env.WEB_PUSH_SUBJECT || "mailto:admin@pinclips.app",
  })));
  const unsigned = head + "." + body;
  const jwk = JSON.parse(privateJwk) as JsonWebKey;
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    toArrayBuffer(encoder.encode(unsigned)),
  ));
  return unsigned + "." + b64url(signature);
}

async function encryptPayload(subscription: SubscriptionRow, payload: Uint8Array) {
  if (payload.length > 3900) throw new Error("Web Push payload is too large.");
  const clientPublic = fromB64url(subscription.p256dh);
  const authSecret = fromB64url(subscription.auth);
  if (clientPublic.length !== 65 || authSecret.length !== 16) {
    throw new Error("Invalid Web Push subscription keys.");
  }

  const clientKey = await crypto.subtle.importKey(
    "raw",
    toArrayBuffer(clientPublic),
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const serverPair = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  );
  const serverPublic = new Uint8Array(await crypto.subtle.exportKey("raw", serverPair.publicKey));
  const sharedSecret = new Uint8Array(await crypto.subtle.deriveBits(
    { name: "ECDH", public: clientKey },
    serverPair.privateKey,
    256,
  ));

  const authPrk = await hmac(authSecret, sharedSecret);
  const info = concat(encoder.encode("WebPush: info\0"), clientPublic, serverPublic);
  const ikm = await hkdfExpand(authPrk, info, 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = await hkdfExpand(prk, encoder.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdfExpand(prk, encoder.encode("Content-Encoding: nonce\0"), 12);
  const aesKey = await crypto.subtle.importKey("raw", toArrayBuffer(cek), { name: "AES-GCM" }, false, ["encrypt"]);
  const record = concat(payload, new Uint8Array([2]));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: toArrayBuffer(nonce), tagLength: 128 },
    aesKey,
    toArrayBuffer(record),
  ));

  // RFC 8291 aes128gcm single-record body: salt | rs | key-id length | key-id | ciphertext.
  const recordSize = new Uint8Array([0, 0, 16, 0]); // 4096 bytes
  const body = concat(salt, recordSize, new Uint8Array([serverPublic.length]), serverPublic, ciphertext);
  return body;
}

async function sendOne(subscription: SubscriptionRow, payload: Uint8Array): Promise<Response> {
  const publicKey = process.env.WEB_PUSH_VAPID_PUBLIC_KEY;
  if (!publicKey) throw new Error("Web Push VAPID public key is not configured.");
  const token = await createVapidToken(subscription.endpoint);
  const encrypted = await encryptPayload(subscription, payload);
  return fetch(subscription.endpoint, {
    method: "POST",
    headers: {
      Authorization: "vapid t=" + token + ", k=" + publicKey,
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: "60",
    },
    body: toArrayBuffer(encrypted),
  });
}

export async function sendPushToUser(
  userId: number,
  notice: { title: string; body: string; url?: string },
): Promise<void> {
  if (!process.env.WEB_PUSH_VAPID_PRIVATE_JWK || !process.env.WEB_PUSH_VAPID_PUBLIC_KEY) return;
  let rows: SubscriptionRow[];
  try {
    rows = await db.select({
      id: pushSubscriptions.id,
      endpoint: pushSubscriptions.endpoint,
      p256dh: pushSubscriptions.p256dh,
      auth: pushSubscriptions.auth,
    }).from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
  } catch (error) {
    // A missing migration or temporary push-table issue must never block a DM or activity action.
    console.warn("[push] couldn't load subscriptions", error);
    return;
  }
  const payload = encoder.encode(JSON.stringify({
    title: notice.title.slice(0, 80),
    body: notice.body.slice(0, 180),
    url: notice.url?.startsWith("/") && !notice.url.startsWith("//") ? notice.url : "/",
    tag: "pinclips-" + crypto.randomUUID(),
  }));

  await Promise.all(rows.map(async (subscription) => {
    try {
      const response = await sendOne(subscription, payload);
      if (response.status === 404 || response.status === 410) {
        await db.delete(pushSubscriptions).where(and(
          eq(pushSubscriptions.id, subscription.id),
          eq(pushSubscriptions.userId, userId),
        ));
      } else if (!response.ok) {
        const detail = await response.text().catch(() => "");
        console.warn("[push] delivery failed", response.status, detail.slice(0, 160));
      }
    } catch (error) {
      console.warn("[push] delivery error", error);
    }
  }));
}
