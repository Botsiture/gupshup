import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const output = path.resolve("cloudflare/pages-proxy/public");
const openNext = path.resolve(".open-next");
const assets = path.join(openNext, "assets");
const publicDir = path.resolve("public");
const nextStatic = path.resolve(".next/static");

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await cp(assets, output, { recursive: true });
await cp(publicDir, output, { recursive: true });
await mkdir(path.join(output, "_next", "static"), { recursive: true });
await cp(nextStatic, path.join(output, "_next", "static"), { recursive: true });
await cp(openNext, path.join(output, ".open-next"), { recursive: true });

// Publish a stable, root-level stylesheet URL as a fallback to Next's
// underscore-prefixed CSS chunks. Pages may filter underscore paths.
const cssDir = path.join(nextStatic, "css");
async function collectCss(dir) {
  let files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files = files.concat(await collectCss(full));
    else if (entry.isFile() && entry.name.endsWith(".css")) files.push(full);
  }
  return files.sort();
}
const cssFiles = await collectCss(cssDir);
if (!cssFiles.length) throw new Error("Next.js CSS output is missing");
const css = (await Promise.all(cssFiles.map(file => readFile(file, "utf8")))).join("\n");
// Next's compiled CSS only contains imported files. The hand-written Pixora
// styles live in public/pixora.css, so keep them in the published fallback
// stylesheet instead of overwriting them with the compiled CSS alone.
const sourcePublicCss = await readFile(path.join(publicDir, "pixora.css"), "utf8");
const customMarker = "/* Auth branding and legal link */";
const customStart = sourcePublicCss.indexOf(customMarker);
const publishedCss = css + "\n" + (customStart >= 0 ? sourcePublicCss.slice(customStart) : "");
await writeFile(path.join(output, "pixora.css"), publishedCss, "utf8");
// Pages runs the OpenNext worker in advanced mode. Its ASSETS binding points
// at .open-next/assets, so publish the fallback stylesheet there as well.
// Writing only to the Pages output root leaves the worker unable to resolve it.
await writeFile(path.join(assets, "pixora.css"), publishedCss, "utf8");

await writeFile(
  path.join(output, "_worker.js"),
  `import worker from "./.open-next/worker.js";

export default {
  fetch(request, env, ctx) {
    const pathname = new URL(request.url).pathname;
    const isStaticAsset =
      pathname === "/pixora.css" ||
      pathname.startsWith("/_next/static/") ||
      /\\.(?:css|js|mjs|map|svg|png|jpe?g|webp|avif|gif|ico|woff2?|ttf|otf|mp4|webm)$/i.test(pathname);

    if (isStaticAsset && env.ASSETS) {
      return env.ASSETS.fetch(request).then((response) => {
        if (response.status !== 404) return response;
        return worker.fetch(request, env, ctx);
      });
    }

    return worker.fetch(request, env, ctx);
  },
};
`,
  "utf8",
);
await writeFile(
  path.join(output, ".assetsignore"),
  "_worker.js\n.open-next/**\n.assetsignore\n!_next\n!_next/**\n",
  "utf8",
);
console.log(`Prepared Cloudflare Pages output with ${cssFiles.length} root-level CSS file(s):`, output);
