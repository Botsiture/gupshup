"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, compact } from "@/lib/client";
import type { PostDTO } from "@/lib/types";
import { useBackLayer } from "@/lib/backStack";
import { useApp } from "./app";
import { usePostActions } from "./PostCard";
import { ReelAudioButton, ReelAudioLine } from "./ReelAudio";
import { Avatar, FollowBtn, Icon, Rich, Spinner, VB } from "./ui";

function ReelItem({
  post,
  active,
  near,
  paused,
  onClose,
}: {
  post: PostDTO;
  active: boolean;
  near: boolean;
  paused: boolean;
  onClose: () => void;
}) {
  const app = useApp();
  const { p, setP, like, save, mine, modals } = usePostActions(post);
  const { muted, toggleMute } = app;
  const vid = useRef<HTMLVideoElement>(null);
  const bar = useRef<HTMLElement>(null);
  const [float, setFloat] = useState<"play" | "pause" | null>(null);
  const [burst, setBurst] = useState(0);
  const [buffering, setBuffering] = useState(true);
  const [mediaError, setMediaError] = useState(false);
  const viewReported = useRef(false);
  const viewSessionId = useRef<string | null>(null);
  const lastVideoTime = useRef(0);
  const commentInput = useRef<HTMLInputElement>(null);
  const [comment, setComment] = useState("");
  const [commentBusy, setCommentBusy] = useState(false);
  const lastTap = useRef(0);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => {
    clearTimeout(tapTimer.current);
    clearTimeout(flashTimer.current);
  }, []);

  // The active reel plays while no blocking sheet/modal is above it. The reel
  // comments sheet is NOT blocking: the reel keeps playing behind it, exactly
  // like Instagram.
  useEffect(() => {
    const v = vid.current;
    if (!v) return;
    if (!near && !active) {
      v.preload = "none";
      v.pause();
      return;
    }
    v.preload = "auto";
    if (v.readyState === HTMLMediaElement.HAVE_NOTHING) v.load();
    const shouldPlay = active && !paused && !document.hidden;
    if (!shouldPlay) {
      if (!v.paused) v.pause();
      return;
    }
    const tryPlay = () => {
      if (!active || paused || document.hidden) return;
      if (v.paused) v.play().catch(() => {});
    };
    tryPlay();
    const onReady = () => {
      setBuffering(false);
      tryPlay();
    };
    v.addEventListener("canplay", onReady);
    v.addEventListener("loadeddata", onReady);
    return () => {
      v.removeEventListener("canplay", onReady);
      v.removeEventListener("loadeddata", onReady);
    };
  }, [active, near, paused]);

  useEffect(() => {
    const v = vid.current;
    if (v) v.muted = !active || muted;
  }, [muted, active]);

  useEffect(() => {
    const onVisibility = () => {
      const v = vid.current;
      if (!v) return;
      if (document.hidden) v.pause();
      else if (active && !paused) v.play().catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [active, paused]);

  const flash = (kind: "play" | "pause") => {
    setFloat(kind);
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFloat(null), 650);
  };

  const tap = () => {
    const v = vid.current;
    if (!v) return;
    const now = Date.now();
    clearTimeout(tapTimer.current);
    if (muted || v.muted) {
      v.muted = false;
      if (muted) toggleMute();
      v.play().catch(() => flash("play"));
      lastTap.current = 0;
      return;
    }
    if (now - lastTap.current < 300) {
      like(true);
      setBurst((b) => b + 1);
      lastTap.current = 0;
      return;
    }
    lastTap.current = now;
    tapTimer.current = setTimeout(() => {
      if (v.paused) {
        v.play().catch(() => {});
        flash("play");
      } else {
        v.pause();
        flash("pause");
      }
    }, 300);
  };

  const sendComment = async (raw: string) => {
    const text = raw.trim();
    if (!text || commentBusy || p.commentsOff) return;
    setCommentBusy(true);
    try {
      await api(`/posts/${p.id}/comments`, { body: { body: text } });
      setP((x) => ({ ...x, commentCount: x.commentCount + 1 }));
      setComment((current) => (current.trim() === text ? "" : current));
      window.dispatchEvent(new Event("gs:comments"));
    } catch (e) {
      app.toast((e as Error).message);
    }
    setCommentBusy(false);
  };

  const m = p.media.find((x) => x.type === "video") ?? p.media[0];

  return (
    <div className={"rv-item" + (active ? " active" : "")}>
      <video
        ref={vid}
        className="rv-video"
        src={m?.url}
        poster={m?.type === "image" ? m.url : undefined}
        loop
        playsInline
        muted={!active || muted}
        preload={near || active ? "auto" : "none"}
        draggable={false}
        onContextMenu={(e) => e.preventDefault()}
        onClick={tap}
        onPlaying={() => { setBuffering(false); setMediaError(false); }}
        onLoadedData={() => setBuffering(false)}
        onCanPlay={() => setBuffering(false)}
        onWaiting={() => { if (active) setBuffering(true); }}
        onStalled={() => { if (active) setBuffering(true); }}
        onError={() => { setBuffering(false); setMediaError(true); }}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          if (bar.current && v.duration) bar.current.style.width = (v.currentTime / v.duration) * 100 + "%";
          if (v.currentTime + 0.5 < lastVideoTime.current) {
            viewReported.current = false;
            viewSessionId.current = null;
          }
          lastVideoTime.current = v.currentTime;
          if (active && !paused && v.currentTime >= 2.5 && !viewReported.current) {
            viewReported.current = true;
            const sessionId = viewSessionId.current ?? (viewSessionId.current = crypto.randomUUID());
            api<{ viewCount: number }>("/posts/" + p.id + "/view", { method: "POST", body: { sessionId } })
              .then((d) => {
                if (typeof d?.viewCount === "number") setP((x) => ({ ...x, viewCount: d.viewCount }));
                window.dispatchEvent(new Event("gs:views"));
              })
              .catch(() => { viewReported.current = false; });
          }
        }}
      />
      {active && buffering && !mediaError && (
        <div className="rv-loading" aria-label="Loading video"><Spinner /></div>
      )}
      {active && mediaError && (
        <button
          className="clip-retry"
          onClick={() => {
            const v = vid.current;
            if (!v) return;
            setMediaError(false);
            setBuffering(true);
            v.load();
            v.play().catch(() => setMediaError(true));
          }}
        >
          Tap to retry video
        </button>
      )}
      <div className="rv-shade" />
      {float && (
        <div className="rv-flash" key={float}>
          <div className="pp">
            {float === "pause" ? (
              <svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z" /></svg>
            ) : (
              <svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z" /></svg>
            )}
          </div>
        </div>
      )}
      {burst > 0 && (
        <div className="burst" key={burst}>
          <Icon n="heart" fill />
        </div>
      )}

      <div className="rv-rail">
        <div className="clip-like-action">
          <button
            className={"rv-action" + (p.liked ? " liked" : "")}
            aria-label="Like Clip"
            aria-pressed={p.liked}
            onClick={() => like(!p.liked)}
          >
            <Icon n="heart" />
          </button>
          {!p.hideLikes && (
            <button
              className="rv-count"
              aria-label={`View ${p.likeCount} likes`}
              onClick={() => app.openUsers("People who liked this", `/posts/${p.id}/likes`)}
            >
              {compact(p.likeCount)}
            </button>
          )}
        </div>
        <button className="rv-action" aria-label="Comments" onClick={() => app.openPost(p.id, "clip-comments")}>
          <Icon n="comment" />
          <span>{compact(p.commentCount)}</span>
        </button>
        <button className="rv-action" aria-label="Share" onClick={() => app.share(p.id)}>
          <Icon n="send" />
          {p.shareCount > 0 && <span>{compact(p.shareCount)}</span>}
        </button>
        <button className={"rv-action" + (p.saved ? " saved" : "")} aria-label="Save" onClick={save}>
          <Icon n="bookmark" />
          {p.saveCount > 0 && <span>{compact(p.saveCount)}</span>}
        </button>
        <ReelAudioButton label={p.metadata?.audioLabel ?? ""} owner={p.username} postId={p.id} audioSourcePostId={p.metadata?.audioSourcePostId} thumbnailUrl={p.avatarUrl} saved={p.saved} mine={mine} onSave={save} onNavigate={onClose} />
      </div>

      <div className="rv-info">
        <div className="rv-author">
          <Link href={`/${p.username}`} onClick={onClose}>
            <Avatar u={p} size={34} />
          </Link>
          <Link href={`/${p.username}`} onClick={onClose}>
            <b>{p.username}<VB show={p.verified} /></b>
          </Link>
          {!mine && p.rel === "none" && <FollowBtn username={p.username} rel={p.rel} />}
        </div>
        {p.caption && <p><Rich text={p.caption} /></p>}
        {p.metadata?.productTag?.name && p.metadata.productTag.url && (
          <a className="post-product-tag reel-product-tag" href={p.metadata.productTag.url} target="_blank" rel="noopener noreferrer">
            <span className="post-product-icon"><Icon n="shopping-bag" size={16} /></span>
            <span className="post-product-copy">
              <small>SHOP THIS PRODUCT</small>
              <b>{p.metadata.productTag.name}</b>
              <em>{p.metadata.productTag.price || "View product"}</em>
            </span>
            <Icon n="external-link" size={14} />
          </a>
        )}
        {(p.metadata?.audioLabel || p.metadata?.audioUrl || m?.type === "video") && (
          <ReelAudioLine label={p.metadata?.audioLabel ?? ""} owner={p.username} postId={p.id} audioSourcePostId={p.metadata?.audioSourcePostId} onNavigate={onClose} />
        )}
      </div>
      {!p.commentsOff && (
        <form
          className="rv-commentbar"
          onSubmit={(e) => { e.preventDefault(); void sendComment(comment); }}
        >
          <input
            ref={commentInput}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Add a comment…"
            aria-label="Add a comment"
            maxLength={1000}
            enterKeyHint="send"
          />
          {comment.trim() ? (
            <button type="submit" className="rv-send" disabled={commentBusy}>Post</button>
          ) : (
            <>
              <button type="button" className="rv-quick" aria-label="Comment ❤️" onClick={() => void sendComment("❤️")}>❤️</button>
              <button type="button" className="rv-quick" aria-label="Comment 😂" onClick={() => void sendComment("😂")}>😂</button>
              <button type="button" className="rv-quick" aria-label="Comment 😮" onClick={() => void sendComment("😮")}>😮</button>
              <button type="button" className="rv-quick rv-more" aria-label="Open comments" onClick={() => app.openPost(p.id, "clip-comments")}>+</button>
            </>
          )}
        </form>
      )}
      <div className="rv-prog"><i ref={bar} /></div>
      {modals}
    </div>
  );
}

export default function ReelViewer({
  posts,
  start,
  onClose,
}: {
  posts: PostDTO[];
  start: number;
  onClose: () => void;
}) {
  const app = useApp();
  const { muted, toggleMute } = app;
  useBackLayer(true, onClose);
  const scrollRef = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const first = Math.max(0, Math.min(posts.length - 1, start));
  const [active, setActive] = useState(first);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      const el = scrollRef.current;
      if (!el) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const h = el.clientHeight || 1;
        el.scrollTo({ top: (active + (e.key === "ArrowDown" ? 1 : -1)) * h, behavior: "smooth" });
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [active, onClose]);

  // Jump to the tapped reel before the first paint of the viewer.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || started.current) return;
    started.current = true;
    el.scrollTop = first * (el.clientHeight || window.innerHeight);
  }, [first]);

  const onScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const h = el.clientHeight || 1;
    const idx = Math.max(0, Math.min(posts.length - 1, Math.round(el.scrollTop / h)));
    setActive((prev) => (prev === idx ? prev : idx));
  }, [posts.length]);

  // Any blocking overlay (share, menu, users list, story…) pauses the reel.
  // The reel comments sheet does not block it.
  useEffect(() => {
    const sync = () => {
      const blocking = !!document.querySelector(".ov:not(.clip-comments-mode),.sv,.hub-ov");
      setPaused(blocking || document.hidden);
    };
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  if (!posts.length) return null;

  return (
    <div className="rv" role="dialog" aria-modal="true" aria-label="Clips">
      <div className="rv-stage">
        <div className="rv-top">
          <button type="button" aria-label="Close Clips" onClick={onClose}><Icon n="back" /></button>
          <b>Clips</b>
          <button type="button" aria-label={muted ? "Sound on" : "Mute"} onClick={toggleMute}>
            <Icon n={muted ? "mute" : "volume"} />
          </button>
        </div>
        <div className="rv-scroll" ref={scrollRef} onScroll={onScroll}>
          {posts.map((p, i) => (
            <ReelItem
              key={p.id}
              post={p}
              active={i === active}
              near={Math.abs(i - active) <= 1}
              paused={paused}
              onClose={onClose}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
