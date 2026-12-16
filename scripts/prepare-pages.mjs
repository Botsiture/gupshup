import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const output = path.resolve("cloudflare/pages-proxy/public");
const openNext = path.resolve(".open-next");
const assets = path.join(openNext, "assets");
const worker = path.join(openNext, "worker.js");

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

// Pages serves these files as static assets through its built-in ASSETS binding.
await cp(assets, output, { recursive: true });

// Keep the complete OpenNext runtime tree available to the Pages advanced-mode
// Worker entrypoint. It is excluded from the public asset manifest below.
await cp(openNext, path.join(output, ".open-next"), { recursive: true });

await writeFile(
  path.join(output, "_worker.js"),
  'export { default } from "./.open-next/worker.js";\n',
  "utf8",
);
await writeFile(
  path.join(output, ".assetsignore"),
  "_worker.js\n.open-next/**\n.assetsignore\n",
  "utf8",
);

console.log("Prepared Cloudflare Pages advanced-mode output:", output);
