"use client";
import { useEffect, useRef, useState } from "react";
import { api, GRADIENTS, timeAgo } from "@/lib/client";
import type { StoryGroup } from "@/lib/types";
import { useApp } from "./app";
import { UsersModal } from "./Sheets";
import { Avatar, ConfirmDialog, Icon, Menu } from "./ui";

const IMAGE_STORY_DURATION = 5000;

export default function StoryViewer({ groups: initial, start, highlightId, storyId, onClose }: { groups: StoryGroup[]; start: number; highlightId?: number; storyId?: number; onClose: () => void }) {
  const app = useApp();
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  const [groups, setGroups] = useState(initial);
  const [gi, setGi] = useState(start);
  const [si, setSi] = useState(() => {
    const stories = initial[start]?.stories ?? [];
    if (storyId) {
      const direct = stories.findIndex((item) => item.id === storyId);
      if (direct >= 0) return direct;
    }
    const unseen = stories.findIndex((item) => !item.seen);
    return unseen < 0 ? 0 : unseen;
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
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [holding, setHolding] = useState(false);
  const holdAt = useRef(0);
  const ready = useRef(false);
  const paused = useRef(false);
  const seenSet = useRef(new Set<number>());
  const nextRef = useRef<() => void>(() => {});
  useEffect(() => {
    paused.current = holding || overlay !== null || typing || confirmDelete !== null;
  }, [holding, overlay, typing, confirmDelete]);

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
  const prevRef = useRef<() => void>(() => {});
  useEffect(() => {
    nextRef.current = next;
    prevRef.current = prev;
  });

  // progress loop
  useEffect(() => {
    if (!s) return;
    bars.current.forEach((b, i) => b && (b.style.width = i < si ? "100%" : "0%"));
    // A cached image or video can already be ready before its load handler runs;
    // checking here keeps image vibes from getting stuck at 0%.
    const img = imgRef.current;
    const v0 = vid.current;
    ready.current = s.type === "text"
      || (s.type === "image" && !!img && img.complete && img.naturalWidth > 0)
      || (s.type === "video" && !!v0 && v0.readyState >= 2);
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
          if (paused.current) {
            if (!v.paused) v.pause();
          } else if (v.paused && !v.ended && ready.current) {
            v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
          }
        }
      } else if (ready.current && !paused.current) {
        el += dt;
        if (bar) bar.style.width = Math.min(el / IMAGE_STORY_DURATION, 1) * 100 + "%";
        if (el >= IMAGE_STORY_DURATION) return nextRef.current();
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
    const viewUrl = highlightId
      ? `/highlights/${highlightId}/stories/${s.id}/view`
      : `/stories/${s.id}/view`;
    setGroups((gs) => gs.map((x, i) => (i !== gi ? x : { ...x, stories: x.stories.map((y) => (y.id === s.id ? { ...y, seen: true } : y)), allSeen: x.stories.every((y) => y.id === s.id || y.seen) })));
    api(viewUrl, { body: {} })
      .then(() => window.dispatchEvent(new Event("gs:stories")))
      .catch(() => {});
  }, [s, g, gi, highlightId]);

  const hasStorySubOverlay = overlay !== null || confirmDelete !== null;
  const pendingHistoryBack = useRef(0);
  const subOverlayRef = useRef(hasStorySubOverlay);
  useEffect(() => {
    subOverlayRef.current = hasStorySubOverlay;
  }, [hasStorySubOverlay]);

  // Treat the story viewer as one navigation-history entry.
  // Android/browser Back closes this viewer first, then the previous page remains in history.
  useEffect(() => {
    const marker = "__pixoraStoryViewer";
    if (pendingHistoryBack.current) {
      window.clearTimeout(pendingHistoryBack.current);
      pendingHistoryBack.current = 0;
    }
    const current = window.history.state && typeof window.history.state === "object" ? window.history.state : {};
    if (!current[marker]) window.history.pushState({ ...current, [marker]: true }, "", window.location.href);
    let popped = false;
    const onPop = () => {
      if (subOverlayRef.current) {
        // The single Back press dismisses the open story menu/dialog.
        setOverlay(null);
        setConfirmDelete(null);
        const state = window.history.state && typeof window.history.state === "object" ? window.history.state : {};
        if (!state.__pixoraStoryViewer) {
          window.history.pushState({ ...state, __pixoraStoryViewer: true }, "", window.location.href);
        }
        return;
      }
      popped = true;
      onCloseRef.current();
    };
    const keydown = (event: KeyboardEvent) => {
      if (/INPUT|TEXTAREA/.test((event.target as HTMLElement).tagName)) return;
      if (event.key === "Escape") {
        onCloseRef.current();
      } else if (event.key === "ArrowRight") {
        nextRef.current();
      } else if (event.key === "ArrowLeft") {
        prevRef.current();
      }
    };
    window.addEventListener("popstate", onPop);
    window.addEventListener("keydown", keydown);
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("keydown", keydown);
      document.body.style.overflow = oldOverflow;
      window.dispatchEvent(new Event("gs:stories"));
      if (!popped && window.history.state?.[marker]) {
        // Defer the pop so React StrictMode's immediate effect re-run can reclaim it.
        pendingHistoryBack.current = window.setTimeout(() => {
          pendingHistoryBack.current = 0;
          if (window.history.state?.[marker]) window.history.back();
        }, 0);
      }
    };
    // The callback refs keep this history entry stable while stories advance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const empty = !g || !s;
  useEffect(() => {
    if (!empty) return;
    const timer = window.setTimeout(() => onCloseRef.current(), 0);
    return () => window.clearTimeout(timer);
  }, [empty]);

  if (!g || !s) return null;

  const press = (dir: 1 | -1) => ({
    onPointerDown: () => {
      holdAt.current = Date.now();
      setHolding(true);
    },
    onPointerUp: () => {
      setHolding(false);
      if (Date.now() - holdAt.current < 260) (dir > 0 ? next : prev)();
    },
    onPointerLeave: () => setHolding(false),
    onPointerCancel: () => setHolding(false),
  });

  const like = async () => {
    const on = !s.liked;
    setGroups((gs) => gs.map((x, i) => (i !== gi ? x : { ...x, stories: x.stories.map((y) => (y.id === s.id ? { ...y, liked: on } : y)) })));
    const likeUrl = highlightId
      ? `/highlights/${highlightId}/stories/${s.id}/like`
      : `/stories/${s.id}/like`;
    api(likeUrl, { body: { on } }).catch((error) => app.toast((error as Error).message));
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

  const storyLink = () => {
    const url = new URL(`/${encodeURIComponent(g.user.username)}`, window.location.origin);
    if (highlightId) url.searchParams.set("highlight", String(highlightId));
    url.searchParams.set("story", String(s.id));
    return url.toString();
  };

  const shareStory = async () => {
    const url = storyLink();
    try {
      if (navigator.share) {
        await navigator.share({ title: `Story by @${g.user.username}`, text: "View this story on Pixora", url });
      } else {
        await navigator.clipboard.writeText(url);
        app.toast("Story link copied");
      }
    } catch (error) {
      if ((error as DOMException).name === "AbortError") return;
      try {
        await navigator.clipboard.writeText(url);
        app.toast("Story link copied");
      } catch {
        app.toast("Couldn't share this story");
      }
    }
  };

  const copyStoryLink = async () => {
    try {
      await navigator.clipboard.writeText(storyLink());
      app.toast("Story link copied");
    } catch {
      app.toast("Couldn't copy the story link");
    }
  };

  const reportStory = async () => {
    try {
      const reportUrl = highlightId
        ? `/highlights/${highlightId}/report`
        : `/stories/${s.id}/report`;
      await api(reportUrl, { body: { reason: "story" } });
      app.toast("Story reported");
    } catch (error) {
      app.toast((error as Error).message);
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
    <div className="sv" onMouseDown={(e) => e.target === e.currentTarget && onClose()} onContextMenu={(e) => e.preventDefault()}>
      <button className="sv-arrow l" onClick={prev} aria-label="Previous story">‹</button>
      <button className="sv-arrow r" onClick={next} aria-label="Next story">›</button>

      <div className="sv-card" key={gi + "-" + g.user.id} style={s.type === "text" ? { background: s.bg || GRADIENTS[0] } : undefined}>
        {s.type === "image" && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={s.id}
            className="md"
            src={s.url}
            alt=""
            draggable={false}
            ref={(el) => {
              imgRef.current = el;
              // A cached image may already be complete before onLoad can fire.
              if (el?.complete && el.naturalWidth > 0) ready.current = true;
            }}
            onContextMenu={(e) => e.preventDefault()}
            onLoad={() => (ready.current = true)}
            onError={() => (ready.current = true)}
          />
        )}
        {s.type === "video" && (
          <video
            key={s.id}
            ref={(el) => {
              vid.current = el;
              // A cached video can become ready before React's handler runs.
              if (el && el.readyState >= 2) ready.current = true;
            }}
            className="md"
            src={s.url}
            playsInline
            autoPlay
            preload="auto"
            onContextMenu={(e) => e.preventDefault()}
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

        </div>

        <div className="sv-nav l" {...press(-1)} />
        <div className="sv-nav r" {...press(1)} />

        <div className="sv-bot">
          {g.isMe ? (
            <button className="btn" style={{ background: "rgba(0,0,0,.4)", color: "#fff" }} onClick={() => setOverlay("viewers")}>
              <Icon n="eye" size={15} style={{ verticalAlign: -3, marginRight: 6 }} />
              Seen by {s.viewCount}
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
          <button className="xbtn sv-more" aria-label="More story actions" onClick={() => setOverlay("menu")}>
            <Icon n="more" />
          </button>
        </div>
      </div>

      {overlay === "viewers" && <UsersModal title={`Seen by (${s.viewCount})`} url={highlightId ? `/highlights/${highlightId}/stories/${s.id}/viewers` : `/stories/${s.id}/viewers`} onClose={() => setOverlay(null)} />}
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
          items={g.isMe ? [
            { label: "Seen by and likes", run: () => setOverlay("viewers") },
            { label: "Share story", run: () => void shareStory() },
            { label: "Copy story link", run: () => void copyStoryLink() },
            ...(highlightId
              ? [{ label: "Delete highlight", red: true, run: () => setConfirmDelete("highlight") }]
              : [
                  { label: "Add to highlights", run: () => {
                    const url = `/${encodeURIComponent(g.user.username)}?hl=1`;
                    window.history.replaceState({}, "", url);
                    window.location.reload();
                  } },
                  { label: "Delete story", red: true, run: del },
                ]),
          ] : [
            { label: "Share story", run: () => void shareStory() },
            { label: "Copy story link", run: () => void copyStoryLink() },
            { label: "Report story", red: true, run: () => void reportStory() },
          ]}
        />
      )}
    </div>
  );
}
