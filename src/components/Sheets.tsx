"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type UIEvent } from "react";
import { api, timeAgo } from "@/lib/client";
import type { UserLite } from "@/lib/types";
import { useApp, type AudioShareSelection } from "./app";
import { actionWave, Avatar, FollowBtn, Icon, Modal, Spinner, VB } from "./ui";

/* followers / following / likers / story viewers */
export function UsersModal({ title, url, onClose }: { title: string; url: string; onClose: () => void }) {
  const { me } = useApp();
  const isLikes = url.includes("/likes");
  const [items, setItems] = useState<(UserLite & { liked?: boolean })[] | null>(null);
  const [err, setErr] = useState("");
  const [searchText, setSearchText] = useState("");
  const [query, setQuery] = useState("");
  const [next, setNext] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingRef = useRef(false);
  const queryVersion = useRef(0);

  useEffect(() => {
    const onFollow = (event: Event) => {
      const detail = (event as CustomEvent<{ username: string; rel: UserLite["rel"] }>).detail;
      if (!detail) return;
      setItems((list) => list?.map((u) => (u.username.toLowerCase() === detail.username ? { ...u, rel: detail.rel } : u)) ?? list);
    };
    window.addEventListener("gs:follow", onFollow);
    return () => window.removeEventListener("gs:follow", onFollow);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(searchText.trim()), 180);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  useEffect(() => {
    let active = true;
    const version = ++queryVersion.current;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setItems(null);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNext(null);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTotal(0);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setErr("");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoadingMore(false);
    loadingRef.current = false;
    const endpoint = isLikes ? `${url}?q=${encodeURIComponent(query.trim())}` : url;
    api<{ items: UserLite[]; total?: number; next?: string | null }>(endpoint)
      .then((d) => {
        if (!active || queryVersion.current !== version) return;
        setItems(d.items);
        setTotal(d.total ?? d.items.length);
        setNext(d.next ?? null);
      })
      .catch((e) => {
        if (active && queryVersion.current === version) setErr(e.message);
      });
    return () => { active = false; };
  }, [url, isLikes, query]);

  const loadMore = async () => {
    if (!isLikes || !next || loadingRef.current) return;
    loadingRef.current = true;
    setLoadingMore(true);
    const version = queryVersion.current;
    try {
      const endpoint = `${url}?q=${encodeURIComponent(query.trim())}&cursor=${encodeURIComponent(next)}`;
      const d = await api<{ items: UserLite[]; next?: string | null }>(endpoint);
      if (queryVersion.current !== version) return;
      setItems((current) => [...(current ?? []), ...d.items]);
      setNext(d.next ?? null);
    } catch (e) {
      if (queryVersion.current === version) setErr((e as Error).message);
    } finally {
      if (queryVersion.current === version) {
        loadingRef.current = false;
        setLoadingMore(false);
      }
    }
  };

  const onListScroll = (event: UIEvent<HTMLDivElement>) => {
    const el = event.currentTarget;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 180) void loadMore();
  };

  return (
    <Modal onClose={onClose} title={isLikes ? "Likes" : title} width={440} className={isLikes ? "users-likes-mode" : undefined}>
      {isLikes && (
        <div className="likes-sheet-head">
          <div className="likes-sheet-count">{total.toLocaleString()} likes</div>
          <div className="search likes-search">
            <Icon n="search" />
            <input
              type="search"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              placeholder="Search people…"
              aria-label="Search people who liked this"
              autoComplete="off"
            />
          </div>
        </div>
      )}
      <div className="mb likes-sheet-list" onScroll={onListScroll} style={{ minHeight: 160, maxHeight: isLikes ? "70dvh" : "60dvh" }}>
        {err ? (
          <p className="sub" style={{ textAlign: "center", padding: 30 }}><Icon n="lock" /> {err}</p>
        ) : !items ? (
          <Spinner />
        ) : items.length === 0 ? (
          <p className="sub" style={{ textAlign: "center", padding: 30 }}>{isLikes && query.trim() ? "No people found" : "Nothing here yet"}</p>
        ) : (
          <>
            {items.map((u) => (
              <div key={u.id} className="li" style={{ cursor: "default" }}>
                <Link href={`/${u.username}`} onClick={onClose}>
                  <Avatar u={u} size={42} />
                </Link>
                <Link href={`/${u.username}`} onClick={onClose} style={{ flex: 1, minWidth: 0 }}>
                  <b style={{ fontSize: 13.5, display: "block" }}>{u.username}<VB show={u.verified} /></b>
                  <small style={{ color: "var(--mu)", fontSize: 12 }}>{u.name}{u.liked ? " · Liked" : ""}{u.viewedAt ? ` · Seen ${timeAgo(u.viewedAt)}` : ""}</small>
                </Link>
                {u.id !== me.id && <FollowBtn username={u.username} rel={u.rel ?? "none"} />}
              </div>
            ))}
            {loadingMore && <Spinner />}
          </>
        )}
      </div>
    </Modal>
  );
}

/* send a post to friends via Gupshup (DM) */
export function ShareSheet({ postId, audio, onClose }: { postId?: number; audio?: AudioShareSelection; onClose: () => void }) {
  const { toast } = useApp();
  const [items, setItems] = useState<UserLite[] | null>(null);
  const [sel, setSel] = useState<number[]>([]);
  const [note, setNote] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    api<{ items: UserLite[] }>("/share/targets").then((d) => setItems(d.items)).catch(() => setItems([]));
  }, []);
  const list = (items ?? []).filter((u) => !q || (u.username + u.name).toLowerCase().includes(q.toLowerCase()));
  const bumpShare = () => {
    if (!postId) return;
    api<{ shareCount: number }>(`/posts/${postId}/share`, { method: "POST" })
      .then((d) => window.dispatchEvent(new CustomEvent("gs:shared", { detail: { postId, shareCount: d.shareCount } })))
      .catch(() => {});
  };
  const send = (button?: HTMLElement | null) => {
    if (!sel.length || (!postId && !audio)) return;
    const targets = [...sel];
    const text = note.trim();
    const rect = button?.getBoundingClientRect();
    const origin = rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : null;
    onClose();
    bumpShare();
    toast(audio
      ? (targets.length === 1 ? "Audio sent to 1 person" : `Audio sent to ${targets.length} people`)
      : (targets.length === 1 ? "Sent to 1 person" : `Sent to ${targets.length} people`));
    if (origin) requestAnimationFrame(() => requestAnimationFrame(() => actionWave(origin)));
    window.dispatchEvent(new Event("gs:counts"));
    window.dispatchEvent(new Event("gs:chats"));
    (async () => {
      for (const id of targets) {
        const chat = await api<{ id: number }>("/chats", { body: { userId: id } });
        const message = audio
          ? { kind: "audio", body: JSON.stringify({ key: audio.key, title: audio.title }), mediaUrl: audio.thumbnailUrl ?? undefined }
          : { kind: "post", postId };
        await api(`/chats/${chat.id}/messages`, { body: message });
        if (text) await api(`/chats/${chat.id}/messages`, { body: { kind: "text", body: text } });
      }
    })()
      .then(() => {
        window.dispatchEvent(new Event("gs:counts"));
        window.dispatchEvent(new Event("gs:chats"));
      })
      .catch((e) => toast((e as Error).message));
  };
  const copy = async () => {
    const url = audio
      ? `${location.origin}/audio/${encodeURIComponent(audio.key)}`
      : `${location.origin}/p/${postId}`;
    let copied = false;
    try {
      await navigator.clipboard.writeText(url);
      copied = true;
    } catch {
      try {
        const ta = document.createElement("textarea");
        ta.value = url;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    if (copied) {
      toast("Link copied");
      bumpShare();
    } else {
      toast("Couldn't copy the link. Copy it manually: " + url);
    }
    onClose();
  };
  return (
    <Modal onClose={onClose} title={audio ? "Share audio" : "Share"} width={440}>
      {audio && (
        <div className="share-audio-preview">
          {audio.thumbnailUrl
            ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={audio.thumbnailUrl} alt="" />
            : <span><Icon n="music" size={22} /></span>}
          <b>{audio.title}</b>
        </div>
      )}
      <div style={{ padding: "10px 16px 0" }}>
        <input className="inp" placeholder="Search people…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="mb" style={{ minHeight: 180, maxHeight: "44dvh" }}>
        {!items ? (
          <Spinner />
        ) : list.length === 0 ? (
          <p className="sub" style={{ textAlign: "center", padding: 24 }}>No one found. Follow someone first!</p>
        ) : (
          list.map((u) => {
            const on = sel.includes(u.id);
            return (
              <div key={u.id} className={"li" + (on ? " on" : "")} onClick={() => setSel(on ? sel.filter((x) => x !== u.id) : [...sel, u.id])}>
                <Avatar u={u} size={40} />
                <p><b>{u.username}</b><small>{u.name}</small></p>
                <span style={{ width: 22, height: 22, borderRadius: "50%", border: "2px solid " + (on ? "var(--lime)" : "rgba(255,255,255,.3)"), background: on ? "var(--lime)" : "none", color: "#111", display: "grid", placeItems: "center", transition: "all .25s var(--ease)" }}>
                  {on && <Icon n="check" size={13} style={{ strokeWidth: 3 }} />}
                </span>
              </div>
            );
          })
        )}
      </div>
      <div style={{ padding: 12, borderTop: "1px solid var(--ln)", display: "grid", gap: 10 }}>
        {sel.length > 0 && <input className="inp" placeholder="Add a note (optional)…" value={note} onChange={(e) => setNote(e.target.value)} />}
        <div className="row">
          <button className="btn" onClick={copy}><Icon n="link" size={14} style={{ verticalAlign: -2, marginRight: 6 }} />Link copy</button>
          <button className="btn lime" style={{ flex: 1 }} disabled={!sel.length} onClick={(event) => send(event.currentTarget)}>
            {sel.length ? `Send (${sel.length})` : "Select someone"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
