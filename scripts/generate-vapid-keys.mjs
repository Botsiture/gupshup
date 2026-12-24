import { generateKeyPairSync } from "node:crypto";

const { privateKey, publicKey } = generateKeyPairSync("ec", {
  namedCurve: "prime256v1",
});
const privateJwk = privateKey.export({ format: "jwk" });
const publicJwk = publicKey.export({ format: "jwk" });
if (!privateJwk.d || !publicJwk.x || !publicJwk.y) {
  throw new Error("Failed to create P-256 VAPID key material.");
}
const encode = (value) => Buffer.from(value).toString("base64url");
const publicBytes = Buffer.concat([
  Buffer.from([4]),
  Buffer.from(publicJwk.x, "base64url"),
  Buffer.from(publicJwk.y, "base64url"),
]);
console.log("# Store these as encrypted server-side environment variables. Never expose the private JWK.");
console.log("WEB_PUSH_VAPID_PUBLIC_KEY=" + encode(publicBytes));
console.log("WEB_PUSH_VAPID_PRIVATE_JWK=" + JSON.stringify(privateJwk));
console.log("WEB_PUSH_SUBJECT=mailto:admin@your-domain.example");
