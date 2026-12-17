"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, compact } from "@/lib/client";
import type { UserLite } from "@/lib/types";
import { Avatar, Icon, VB } from "./ui";

type Recent = { t: "u"; username: string; name: string; avatarUrl: string | null } | { t: "h"; tag: string };
type Res = { users: UserLite[]; tags: { tag: string; n: number }[] };

export default function Search() {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [res, setRes] = useState<Res | null>(null);
  const [trend, setTrend] = useState<{ tag: string; n: number }[]>([]);
  const [recent, setRecent] = useState<Recent[]>([]);
  const box = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    try {
      setRecent(JSON.parse(localStorage.getItem("gs-recent") || "[]"));
    } catch {}
  }, []);

  useEffect(() => {
    const d = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", d);
    return () => document.removeEventListener("mousedown", d);
  }, []);

  useEffect(() => {
    if (open && !trend.length) api<{ tags: { tag: string; n: number }[] }>("/trending").then((d) => setTrend(d.tags)).catch(() => {});
  }, [open, trend.length]);

  useEffect(() => {
    const t = q.trim();
    if (!t) {
      setRes(null);
      return;
    }
    let alive = true;
    const h = setTimeout(() => {
      api<Res>("/search?q=" + encodeURIComponent(t))
        .then((d) => alive && setRes(d))
        .catch(() => {});
    }, 200);
    return () => {
      alive = false;
      clearTimeout(h);
    };
  }, [q]);

  const save = (r: Recent) => {
    const next = [r, ...recent.filter((x) => JSON.stringify(x) !== JSON.stringify(r))].slice(0, 8);
    setRecent(next);
    localStorage.setItem("gs-recent", JSON.stringify(next));
  };
  const clear = () => {
    setRecent([]);
    localStorage.removeItem("gs-recent");
  };
  const close = () => {
    setOpen(false);
    setQ("");
    (document.activeElement as HTMLElement | null)?.blur();
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const t = q.trim();
    if (!t) return;
    if (t.startsWith("#")) {
      router.push(`/tag/${encodeURIComponent(t.slice(1).toLowerCase())}`);
      close();
    } else if (res?.users[0]) {
      const u = res.users[0];
      save({ t: "u", username: u.username, name: u.name, avatarUrl: u.avatarUrl });
      router.push(`/${u.username}`);
      close();
    } else if (res?.tags[0]) {
      router.push(`/tag/${res.tags[0].tag}`);
      close();
    }
  };

  const tagRow = (tag: string, n?: number) => (
    <Link key={"t" + tag} href={`/tag/${tag}`} className="li" onClick={() => { save({ t: "h", tag }); close(); }}>
      <span className="ci" style={{ ["--c" as string]: "rgba(255,255,255,.12)", color: "var(--lime)", fontSize: 16 }}>#</span>
      <p>
        <b>#{tag}</b>
        {n !== undefined && <small>{n} posts</small>}
      </p>
    </Link>
  );

  return (
    <div className="search" ref={box} role="search">
      <Icon n="search" />
      <form onSubmit={submit} style={{ flex: 1, display: "flex" }}>
        <input
          id="gs-search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => setOpen(true)}
          placeholder="Search people, #tags, or locations…"
          autoComplete="off"
          aria-label="Search"
          style={{ flex: 1, minWidth: 0, background: "none", border: 0, outline: 0, color: "var(--tx)", font: "inherit" }}
        />
      </form>
      <kbd>⌘K</kbd>
      {open && (
        <div className="dd">
          {!q.trim() ? (
            <>
              {recent.length > 0 && (
                <>
                  <h3 style={{ display: "flex", justifyContent: "space-between" }}>
                    Recent searches <button onClick={clear} className="link" style={{ fontSize: 11, textTransform: "none" }}>Clear</button>
                  </h3>
                  {recent.map((r, i) =>
                    r.t === "u" ? (
                      <Link key={i} href={`/${r.username}`} className="li" onClick={close}>
                        <Avatar u={r} size={36} />
                        <p><b>{r.username}</b><small>{r.name}</small></p>
                      </Link>
                    ) : (
                      tagRow(r.tag)
                    ),
                  )}
                </>
              )}
              <h3>Trending now</h3>
              {trend.length === 0 && <p className="sub" style={{ padding: "6px 10px 10px" }}>Loading…</p>}
              {trend.slice(0, 6).map((t) => tagRow(t.tag, t.n))}
            </>
          ) : !res ? (
            <div className="spin" />
          ) : res.users.length + res.tags.length === 0 ? (
            <p className="sub" style={{ padding: 16, textAlign: "center" }}>“{q}” No results found for 🤷</p>
          ) : (
            <>
              {res.users.length > 0 && <h3>People</h3>}
              {res.users.map((u) => (
                <Link key={u.id} href={`/${u.username}`} className="li" onClick={() => { save({ t: "u", username: u.username, name: u.name, avatarUrl: u.avatarUrl }); close(); }}>
                  <Avatar u={u} size={36} />
                  <p>
                    <b>{u.username}<VB show={u.verified} /></b>
                    <small>{u.name} · {compact(u.followers ?? 0)} followers</small>
                  </p>
                </Link>
              ))}
              {res.tags.length > 0 && <h3>Tags</h3>}
              {res.tags.map((t) => tagRow(t.tag, t.n))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
