import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const output = path.resolve("cloudflare/pages-proxy/public");
const openNext = path.resolve(".open-next");
const assets = path.join(openNext, "assets");
const publicDir = path.resolve("public");
const nextStatic = path.resolve(".next/static");

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

// Publish the complete OpenNext asset tree at the Pages root.
await cp(assets, output, { recursive: true });

// Explicitly publish Next's public files (logo, icons, manifest, etc.).
// This is intentionally redundant with framework asset collection so a
// missing public-file copy cannot silently produce broken images.
await cp(publicDir, output, { recursive: true });

// Ensure the CSS/JS chunks referenced by Next's HTML exist at /_next/static.
await mkdir(path.join(output, "_next", "static"), { recursive: true });
await cp(nextStatic, path.join(output, "_next", "static"), { recursive: true });

// Keep the complete OpenNext runtime tree available to the Pages advanced-mode
// Worker entrypoint. It must not be published as public static content.
await cp(openNext, path.join(output, ".open-next"), { recursive: true });

await writeFile(
  path.join(output, "_worker.js"),
  'export { default } from "./.open-next/worker.js";\n',
  "utf8",
);

// Pages normally filters underscore-prefixed assets. Explicitly re-include
// Next's static tree while keeping only the Worker/runtime files private.
await writeFile(
  path.join(output, ".assetsignore"),
  "_worker.js\n.open-next/**\n.assetsignore\n!_next\n!_next/**\n",
  "utf8",
);

console.log("Prepared Cloudflare Pages advanced-mode output:", output);
