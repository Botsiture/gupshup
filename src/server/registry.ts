/* eslint-disable @typescript-eslint/no-explicit-any */
import { getViewer, type Me } from "./auth";
import { HttpError } from "./q";
import { ensureSeed } from "./seed";

export type Ctx = {
  me: Me;
  params: Record<string, string>;
  query: URLSearchParams;
  body: Record<string, any>;
  req: Request;
};
type H = (c: Ctx) => Promise<unknown> | unknown;
const table: { m: string; re: RegExp; keys: string[]; h: H; pub: boolean }[] = [];

export function route(m: string, path: string, h: H, pub = false) {
  const keys: string[] = [];
  const re = new RegExp(
    "^" +
      path.replace(/:(\w+)/g, (_, k) => {
        keys.push(k);
        return "([^/]+)";
      }) +
      "/?$",
  );
  table.push({ m, re, keys, h, pub });
}

export async function dispatch(req: Request): Promise<Response> {
  try {
    await ensureSeed();
    const url = new URL(req.url);
    const path = url.pathname.replace(/^\/api/, "") || "/";
    for (const r of table) {
      if (r.m !== req.method) continue;
      const mm = r.re.exec(path);
      if (!mm) continue;
      const me = await getViewer();
      if (!me && !r.pub) throw new HttpError(401, "Please log in first");
      let body: Record<string, any> = {};
      if (req.method !== "GET") {
        try {
          body = (await req.json()) ?? {};
        } catch {
          body = {};
        }
      }
      const params: Record<string, string> = {};
      r.keys.forEach((k, i) => (params[k] = decodeURIComponent(mm[i + 1])));
      const out = await r.h({ me: me as Me, params, query: url.searchParams, body, req });
      if (out instanceof Response) return out;
      return Response.json(out ?? { ok: true }, { headers: { "Cache-Control": "no-store" } });
    }
    return Response.json({ error: "Not found" }, { status: 404 });
  } catch (e) {
    if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status });
    console.error("[api]", e);
    return Response.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
