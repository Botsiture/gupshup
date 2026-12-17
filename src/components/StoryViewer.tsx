"use client";
import { useEffect, useRef, useState } from "react";
import { api, GRADIENTS, timeAgo } from "@/lib/client";
import type { StoryGroup } from "@/lib/types";
import { useApp } from "./app";
import { UsersModal } from "./Sheets";
import { Avatar, ConfirmDialog, Icon, Menu } from "./ui";

const DUR = 5200;

export default function StoryViewer({ groups: initial, start, highlightId, onClose }: { groups: StoryGroup[]; start: number; highlightId?: number; onClose: () => void }) {
  const app = useApp();
  const [groups, setGroups] = useState(initial);
  const [gi, setGi] = useState(start);
  const [si, setSi] = useState(() => {
    const i = initial[start]?.stories.findIndex((s) => !s.seen) ?? 0;
    return i < 0 ? 0 : i;
  });
  const [overlay, setOverlay] = useState<null | "viewers" | "menu">(null);
  const [typing, setTyping] = useState(false);
  const [reply, setReply] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<"story" | "highlight" | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const g = groups[gi];
  const s = g?.stories[si];

  const bars = useRef<(HTMLElement | null)[]>([]);
  const vid = useRef<HTMLVideoElement>(null);
  const hold = useRef(false);
  const holdAt = useRef(0);
  const ready = useRef(false);
  const paused = useRef(false);
  const seenSet = useRef(new Set<number>());
  const nextRef = useRef<() => void>(() => {});
  paused.current = hold.current || overlay !== null || typing;

  const next = () => {
    if (!g) return onClose();
    if (si < g.stories.length - 1) setSi(si + 1);
    else if (gi < groups.length - 1) {
      const ng = groups[gi + 1];
      const i = ng.stories.findIndex((x) => !x.seen);
      setGi(gi + 1);
      setSi(i < 0 ? 0 : i);
    } else onClose();
  };
  const prev = () => {
    if (si > 0) setSi(si - 1);
    else if (gi > 0) {
      setGi(gi - 1);
      setSi(0);
    } else setSi(0);
  };
  nextRef.current = next;

  // progress loop
  useEffect(() => {
    if (!s) return;
    bars.current.forEach((b, i) => b && (b.style.width = i < si ? "100%" : "0%"));
    ready.current = s.type === "text";
    const bar = bars.current[si];
    let raf = 0;
    let last = performance.now();
    let el = 0;
    const loop = (now: number) => {
      const dt = now - last;
      last = now;
      if (s.type === "video") {
        const v = vid.current;
        if (v && v.duration && bar) {
          bar.style.width = (v.currentTime / v.duration) * 100 + "%";
          if (paused.current) v.pause();
          else if (v.paused && ready.current) v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
        }
      } else if (ready.current && !paused.current) {
        el += dt;
        if (bar) bar.style.width = Math.min(el / DUR, 1) * 100 + "%";
        if (el >= DUR) return nextRef.current();
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gi, si, s?.id]);

  // mark as seen
  useEffect(() => {
    if (!s || !g || g.isMe || s.seen || seenSet.current.has(s.id)) return;
    seenSet.current.add(s.id);
    api(`/stories/${s.id}/view`, { body: {} }).catch(() => {});
    setGroups((gs) => gs.map((x, i) => (i !== gi ? x : { ...x, stories: x.stories.map((y) => (y.id === s.id ? { ...y, seen: true } : y)), allSeen: x.stories.every((y) => y.id === s.id || y.seen) })));
  }, [s, g, gi]);

  // keys + lifecycle
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (/INPUT|TEXTAREA/.test((e.target as HTMLElement).tagName)) return;
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") nextRef.current();
      if (e.key === "ArrowLeft") prev();
    };
    window.addEventListener("keydown", k);
    const o = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", k);
      document.body.style.overflow = o;
      window.dispatchEvent(new Event("gs:stories"));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!g || !s) {
    setTimeout(onClose, 0);
    return null;
  }

  const press = (dir: 1 | -1) => ({
    onPointerDown: () => {
      holdAt.current = Date.now();
      hold.current = true;
    },
    onPointerUp: () => {
      hold.current = false;
      if (Date.now() - holdAt.current < 260) (dir > 0 ? next : prev)();
    },
    onPointerLeave: () => (hold.current = false),
    onPointerCancel: () => (hold.current = false),
  });

  const like = async () => {
    const on = !s.liked;
    setGroups((gs) => gs.map((x, i) => (i !== gi ? x : { ...x, stories: x.stories.map((y) => (y.id === s.id ? { ...y, liked: on } : y)) })));
    api(`/stories/${s.id}/like`, { body: { on } }).catch(() => {});
  };

  const sendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reply.trim()) return;
    try {
      const c = await api<{ id: number }>("/chats", { body: { userId: g.user.id } });
      await api(`/chats/${c.id}/messages`, { body: { kind: "story", body: reply.trim(), mediaUrl: s.url || null } });
      app.toast(`Reply sent to @${g.user.username}`);
      setReply("");
      (document.activeElement as HTMLElement | null)?.blur();
      setTyping(false);
    } catch (x) {
      app.toast((x as Error).message);
    }
  };

  const del = () => setConfirmDelete("story");

  const confirmDel = async () => {
    if (deleteBusy) return;
    setDeleteBusy(true);
    try {
      if (confirmDelete === "highlight" && highlightId) {
        await api(`/highlights/${highlightId}`, { method: "DELETE" });
        setConfirmDelete(null);
        app.toast("Highlight deleted");
        window.dispatchEvent(new Event("gs:stories"));
        onClose();
        return;
      }
      await api(`/stories/${s.id}`, { method: "DELETE" });
      const rest = g.stories.filter((x) => x.id !== s.id);
      setConfirmDelete(null);
      if (!rest.length) {
        onClose();
        return;
      }
      setGroups((gs) => gs.map((x, i) => (i !== gi ? x : { ...x, stories: rest })));
      setSi(Math.min(si, rest.length - 1));
      app.toast("Story deleted");
    } catch (e) {
      app.toast((e as Error).message);
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="sv" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <button className="xbtn sv-x" onClick={onClose} aria-label="Close">
        <Icon n="close" />
      </button>
      <button className="sv-arrow l" onClick={prev} aria-label="Previous story">‹</button>
      <button className="sv-arrow r" onClick={next} aria-label="Next story">›</button>

      <div className="sv-card" key={gi + "-" + g.user.id} style={s.type === "text" ? { background: s.bg || GRADIENTS[0] } : undefined}>
        {s.type === "image" && (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={s.id} className="md" src={s.url} alt="" draggable={false} onLoad={() => (ready.current = true)} onError={() => (ready.current = true)} />
        )}
        {s.type === "video" && (
          <video
            key={s.id}
            ref={vid}
            className="md"
            src={s.url}
            playsInline
            autoPlay
            onLoadedData={() => (ready.current = true)}
            onEnded={() => nextRef.current()}
          />
        )}
        {s.type === "text" && <div className="sv-txt">{s.text}</div>}
        {s.type !== "text" && s.text && <div className="sv-cap">{s.text}</div>}

        <div className="sv-bars">
          {g.stories.map((x, i) => (
            <i key={x.id}>
              <b ref={(el) => { bars.current[i] = el; }} />
            </i>
          ))}
        </div>
        <div className="sv-top">
          <Avatar u={g.user} size={36} />
          <b style={{ fontSize: 13.5 }}>{g.isMe ? "Your story" : g.user.username}</b>
          <span style={{ opacity: 0.75, fontSize: 12.5 }}>{timeAgo(s.createdAt)}</span>
          <span style={{ flex: 1 }} />
          {g.isMe && (
            <button className="xbtn" style={{ background: "rgba(0,0,0,.35)" }} aria-label="Options" onClick={() => setOverlay("menu")}>
              <Icon n="more" />
            </button>
          )}
        </div>

        <div className="sv-nav l" {...press(-1)} />
        <div className="sv-nav r" {...press(1)} />

        <div className="sv-bot">
          {g.isMe ? (
            <button className="btn" style={{ background: "rgba(0,0,0,.4)", color: "#fff" }} onClick={() => setOverlay("viewers")}>
              <Icon n="eye" size={15} style={{ verticalAlign: -3, marginRight: 6 }} />
              {s.viewCount} views
            </button>
          ) : (
            <form onSubmit={sendReply} style={{ display: "flex", flex: 1, gap: 8 }}>
              <input className="inp" placeholder={`Reply to ${g.user.username}…`} value={reply} onChange={(e) => setReply(e.target.value)} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} maxLength={500} />
              {reply.trim() ? (
                <button className="act" aria-label="Send" style={{ color: "#fff" }}>
                  <Icon n="send" />
                </button>
              ) : (
                <button type="button" className={"act" + (s.liked ? " liked" : "")} aria-label="Like" style={{ color: "#fff" }} onClick={like}>
                  <Icon n="heart" />
                </button>
              )}
            </form>
          )}
        </div>
      </div>

      {overlay === "viewers" && <UsersModal title={`Story viewers (${s.viewCount})`} url={`/stories/${s.id}/viewers`} onClose={() => setOverlay(null)} />}
      {confirmDelete && (
        <ConfirmDialog
          title={confirmDelete === "highlight" ? "Delete this highlight?" : "Delete this story?"}
          message={confirmDelete === "highlight" ? "This highlight will be removed from your profile. Your original stories will remain in your archive." : "This story will be permanently removed."}
          confirmLabel={confirmDelete === "highlight" ? "Delete highlight" : "Delete story"}
          danger
          busy={deleteBusy}
          onClose={() => !deleteBusy && setConfirmDelete(null)}
          onConfirm={() => void confirmDel()}
        />
      )}
      {overlay === "menu" && (
        <Menu
          onClose={() => setOverlay(null)}
          items={highlightId ? [
            { label: "Delete highlight", red: true, run: () => setConfirmDelete("highlight") },
          ] : [
            { label: "Delete story", red: true, run: del },
            { label: "Add to highlights", run: () => (window.location.href = `/${app.me.username}?hl=1`) },
          ]}
        />
      )}
    </div>
  );
}
