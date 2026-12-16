import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const output = path.resolve("cloudflare/pages-proxy/public");
const openNext = path.resolve(".open-next");
const assets = path.join(openNext, "assets");

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

// Publish the OpenNext client assets at the Pages output root.
await cp(assets, output, { recursive: true });

// Keep the complete OpenNext runtime tree available to the Pages advanced-mode
// Worker entrypoint. It must not be published as public static content.
await cp(openNext, path.join(output, ".open-next"), { recursive: true });

await writeFile(
  path.join(output, "_worker.js"),
  'export { default } from "./.open-next/worker.js";\n',
  "utf8",
);

// Next.js serves stylesheets, scripts and images below /_next. Explicitly
// unignore that directory so Pages does not omit the underscore-prefixed path.
await writeFile(
  path.join(output, ".assetsignore"),
  "_worker.js\n.open-next/**\n.assetsignore\n!_next/\n!_next/**\n",
  "utf8",
);

console.log("Prepared Cloudflare Pages advanced-mode output:", output);
