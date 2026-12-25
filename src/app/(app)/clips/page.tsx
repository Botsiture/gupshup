"use client";
import Link from "next/link";
import { memo, useEffect, useRef, useState } from "react";
import { api, compact } from "@/lib/client";
import { useEvent, useInfinite } from "@/lib/hooks";
import type { PostDTO } from "@/lib/types";
import { useApp } from "@/components/app";
import { usePostActions } from "@/components/PostCard";
import { ReelAudioButton, ReelAudioLine } from "@/components/ReelAudio";
import { Avatar, dispatchFollow, Empty, Icon, Rich, Spinner, VB } from "@/components/ui";

const Clip = memo(function Clip({
  post,
  active,
  near,
  paused,
  onRemoved,
}: {
  post: PostDTO;
  active: boolean;
  near: boolean;
  paused: boolean;
  onRemoved: (id: number) => void;
}) {
  const { p, like, save, mine, modals, app } = usePostActions(post, () => onRemoved(post.id));
  const { muted, toggleMute } = app;
  const wrap = useRef<HTMLDivElement>(null);
  const vid = useRef<HTMLVideoElement>(null);
  const bar = useRef<HTMLElement>(null);
  const [flash, setFlash] = useState<"play" | "pause" | null>(null);
  const [burst, setBurst] = useState(0);
  const [buffering, setBuffering] = useState(true);
  const [mediaError, setMediaError] = useState(false);
  const viewReported = useRef(false);
  const viewSessionId = useRef<string | null>(null);
  const lastVideoTime = useRef(0);
  const last = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [rel, setRel] = useState(post.rel);
  const relRef = useRef(post.rel);
  useEffect(() => {
    relRef.current = post.rel;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRel(post.rel);
  }, [post.rel]);
  useEffect(() => {
    const onFollow = (event: Event) => {
      const detail = (event as CustomEvent<{ username: string; rel: PostDTO["rel"] }>).detail;
      if (!detail || detail.username !== post.username.toLowerCase()) return;
      relRef.current = detail.rel;
      setRel(detail.rel);
    };
    window.addEventListener("gs:follow", onFollow);
    return () => window.removeEventListener("gs:follow", onFollow);
  }, [post.username]);

  // Buffer the active reel and its neighbours ahead of time so a swipe never lands on a
  // blank first frame. Far-away clips release their buffers.
  useEffect(() => {
    const v = vid.current;
    if (!v) return;
    if (!near && !active) {
      v.preload = "none";
      return;
    }
    if (!active && document.documentElement.classList.contains("data-saver")) {
      v.preload = "none";
      return;
    }
    v.preload = "auto";
    if (v.readyState === HTMLMediaElement.HAVE_NOTHING) v.load();
  }, [active, near]);

  // Exactly one reel plays at a time: the active one, only while no sheet/modal covers
  // it and the tab is visible. Leaving a clip pauses it at once so its audio never bleeds
  // into the next reel, and resuming after a modal keeps the same frame and position.
  useEffect(() => {
    const v = vid.current;
    if (!v) return;
    const shouldPlay = active && !paused && !document.hidden;
    if (!shouldPlay) {
      if (!v.paused) v.pause();
      return;
    }
    v.preload = "auto";
    if (v.readyState === HTMLMediaElement.HAVE_NOTHING) v.load();
    const tryPlay = () => {
      if (!active || paused || document.hidden) return;
      if (v.paused) v.play().catch(() => {});
    };
    if (v.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) tryPlay();
    const onReady = () => {
      setBuffering(false);
      tryPlay();
    };
    v.addEventListener("canplay", onReady);
    v.addEventListener("loadeddata", onReady);
    tryPlay();
    return () => {
      v.removeEventListener("canplay", onReady);
      v.removeEventListener("loadeddata", onReady);
    };
  }, [active, paused]);

  // Only the active reel can ever make sound; every other reel stays muted.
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

  useEffect(() => () => clearTimeout(timer.current), []);

  const tap = () => {
    const v = vid.current;
    if (!v) return;
    const now = Date.now();
    clearTimeout(timer.current);

    // A direct tap is a browser user gesture, so it can enable audible playback.
    // Android's physical volume keys do not expose a mute-state event to web pages.
    if (muted || v.muted) {
      v.muted = false;
      if (muted) toggleMute();
      v.play().catch(() => setFlash("play"));
      setFlash(null);
      last.current = 0;
      return;
    }

    if (now - last.current < 280) {
      like(true);
      setBurst((b) => b + 1);
      last.current = 0;
      return;
    }
    last.current = now;
    timer.current = setTimeout(() => {
      if (v.paused) {
        v.play().catch(() => {});
        setFlash("play");
      } else {
        v.pause();
        setFlash("pause");
      }
      setTimeout(() => setFlash(null), 700);
    }, 280);
  };

  const m = p.media[0];
  return (
    <div className={"clip" + (active ? " active" : "")}>
      <div className="cv" ref={wrap}>
        <video
          ref={vid}
          src={m?.url}
          loop
          playsInline
          muted={!active || muted}
          preload={near || active ? "auto" : "none"}
          draggable={false}
          onContextMenu={(e) => e.preventDefault()}
          onClick={tap}
          onLoadedMetadata={(e) => {
            const video = e.currentTarget;
            if (!video.videoWidth || !video.videoHeight) return;
            // Fit the whole frame inside the top preview area using the video's
            // real aspect ratio: no crop and no letterbox bars, whatever the
            // clip's shape (portrait, square or landscape).
            const ratio = video.videoWidth / video.videoHeight;
            const maxHeight = window.innerHeight * 0.37;
            const maxWidth = window.innerWidth - 32;
            const previewWidth = Math.min(maxHeight * ratio, maxWidth);
            const previewHeight = previewWidth / ratio;
            wrap.current?.style.setProperty("--clip-comment-width", previewWidth + "px");
            wrap.current?.style.setProperty("--clip-comment-height", previewHeight + "px");
          }}
          onPlaying={() => { setBuffering(false); setMediaError(false); }}
          onLoadedData={() => setBuffering(false)}
          onCanPlay={() => setBuffering(false)}
          onWaiting={() => { if (active) setBuffering(true); }}
          onStalled={() => { if (active) setBuffering(true); }}
          onError={() => { setBuffering(false); setMediaError(true); }}
          onTimeUpdate={(e) => {
            const v = e.currentTarget;
            if (bar.current && v.duration) bar.current.style.width = (v.currentTime / v.duration) * 100 + "%";
            // A loop/replay starts a fresh view session. Opening comments does not reset it.
            if (v.currentTime + 0.5 < lastVideoTime.current) {
              viewReported.current = false;
              viewSessionId.current = null;
            }
            lastVideoTime.current = v.currentTime;
            if (active && !paused && v.currentTime >= 2.5 && !viewReported.current) {
              viewReported.current = true;
              const sessionId = viewSessionId.current ?? (viewSessionId.current = crypto.randomUUID());
              api<{ viewCount: number }>("/posts/" + p.id + "/view", { method: "POST", body: { sessionId } })
                .then(() => window.dispatchEvent(new Event("gs:views")))
                .catch(() => { viewReported.current = false; });
            }
          }}
        />
        {active && buffering && !mediaError && <div className="clip-loading" aria-label="Loading video"><Spinner /></div>}
        {active && mediaError && <button className="clip-retry" onClick={() => { const v = vid.current; if (!v) return; setMediaError(false); setBuffering(true); v.load(); v.play().catch(() => setMediaError(true)); }}>Tap to retry video</button>}
        
        <button className="mute" style={{ top: 14, right: 14, bottom: "auto" }} aria-label={muted ? "Sound on" : "Mute"} onClick={toggleMute}>
          <Icon n={muted ? "mute" : "volume"} />
        </button>
        {flash && (
          <div className="pp" key={flash}>
            {flash === "pause" ? (
              <svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z" /></svg>
            ) : (
              <svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z" /></svg>
            )}
          </div>
        )}
        {burst > 0 && (
          <div className="burst" key={burst}>
            <Icon n="heart" fill />
          </div>
        )}
        <div className="info">
          <div className="row" style={{ gap: 8 }}>
            <Link href={`/${p.username}`}>
              <Avatar u={p} size={34} />
            </Link>
            <Link href={`/${p.username}`}>
              <b>{p.username}<VB show={p.verified} /></b>
            </Link>
            {!mine && rel === "none" && (
              <button
                className="fbtn"
                onClick={() => {
                  const prev = relRef.current;
                  const optimistic: PostDTO["rel"] = "accepted";
                  relRef.current = optimistic;
                  setRel(optimistic);
                  dispatchFollow(p.username, optimistic, prev);
                  api<{ rel: PostDTO["rel"] }>(`/users/${p.username}/follow`, { body: { on: true } })
                    .then((d) => {
                      if (d.rel !== optimistic) {
                        relRef.current = d.rel;
                        setRel(d.rel);
                        dispatchFollow(p.username, d.rel, optimistic);
                      }
                    })
                    .catch((e) => {
                      relRef.current = prev;
                      setRel(prev);
                      dispatchFollow(p.username, prev, optimistic);
                      app.toast((e as Error).message);
                    });
                }}
              >
                Follow
              </button>
            )}
          </div>
          {p.caption && <p className="clip-caption"><Rich text={p.caption} /></p>}
          {(p.metadata?.audioLabel || p.metadata?.audioUrl || m?.type === "video") && (
            <ReelAudioLine label={p.metadata?.audioLabel ?? ""} owner={p.username} postId={p.id} audioSourcePostId={p.metadata?.audioSourcePostId} />
          )}
        </div>
        <div className="rail2">
          <div className="clip-like-action">
            <button className={"act" + (p.liked ? " liked" : "")} aria-label="Like" aria-pressed={p.liked} onClick={() => like(!p.liked)}>
              <Icon n="heart" />
            </button>
            {!p.hideLikes && (
              <button
                className="rail-count"
                aria-label={`View ${p.likeCount} likes`}
                onClick={() => app.openUsers("People who liked this", `/posts/${p.id}/likes`)}
              >
                {compact(p.likeCount)}
              </button>
            )}
          </div>
          <button className="act" aria-label="Comments" onClick={() => app.openPost(p.id, "clip-comments")}>
            <Icon n="comment" />
            <span>{compact(p.commentCount)}</span>
          </button>
          <button className="act" aria-label="Share" onClick={() => app.share(p.id)}>
            <Icon n="send" />
            {p.shareCount > 0 && <span>{compact(p.shareCount)}</span>}
          </button>
          <button className={"act" + (p.saved ? " saved" : "")} aria-label="Save" onClick={save}>
            <Icon n="bookmark" />
            {p.saveCount > 0 && <span>{compact(p.saveCount)}</span>}
          </button>
          <ReelAudioButton label={p.metadata?.audioLabel ?? ""} owner={p.username} postId={p.id} audioSourcePostId={p.metadata?.audioSourcePostId} thumbnailUrl={p.avatarUrl} saved={p.saved} mine={mine} onSave={save} onNavigate={() => onRemoved(post.id)} />
        </div>
        <div className="prog"><i ref={bar} /></div>
      </div>
      {modals}
    </div>
  );
});

export default function ClipsPage() {
  const app = useApp();
  const { items, setItems, loading, sentinel, hasMore, reload } = useInfinite<PostDTO>("/clips", ".clips");
  useEvent("gs:posted", reload);
  // No reload on "gs:views": a view is reported a few seconds into every clip,
  // and reloading the list then would replace/shrink the items under the
  // scroller, jump the scroll position and fight pull-to-refresh. The clips
  // rail does not display view counts, so nothing visible goes stale.
  useEvent("gs:refresh", reload);
  const rootRef = useRef<HTMLDivElement>(null);
  const direction = useRef(1);
  const lastTop = useRef(0);
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  // Scroll position drives which reel is active. Switching a little earlier in the swipe
  // direction stops the old reel's audio immediately instead of letting it bleed.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    let raf = 0;
    const compute = () => {
      raf = 0;
      const h = el.clientHeight || 1;
      const top = el.scrollTop;
      if (Math.abs(top - lastTop.current) > 1) direction.current = top > lastTop.current ? 1 : -1;
      lastTop.current = top;
      const raw = direction.current > 0
        ? Math.floor((top + h * 0.72) / h)
        : Math.floor((top + h * 0.28) / h);
      const idx = Math.max(0, Math.min(Math.max(0, items.length - 1), raw));
      setActive((prev) => (prev === idx ? prev : idx));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(compute);
    };
    compute();
    el.addEventListener("scroll", onScroll, { passive: true });
    const ro = new ResizeObserver(onScroll);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", onScroll);
      ro.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [items.length, loading]);

  // Pause the feed reel while any overlay is open. The reel-comments modal mounts
  // its own visible preview video, so there is never doubled audio or two active reels.
  useEffect(() => {
    const syncOverlayState = () => {
      // The reel comments sheet floats above the playing reel and must not pause it.
      const blocking = !!document.querySelector(".ov:not(.clip-comments-mode),.sv,.hub-ov");
      setPaused(blocking || document.hidden);
    };
    const observer = new MutationObserver(syncOverlayState);
    observer.observe(document.body, { childList: true, subtree: true });
    const onVisibility = () => syncOverlayState();
    document.addEventListener("visibilitychange", onVisibility);
    syncOverlayState();
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const remove = (id: number) => setItems((l) => l.filter((x) => x.id !== id));
  const safeActive = Math.min(active, Math.max(0, items.length - 1));

  return (
    <div className="clips" style={{ position: "relative" }} ref={rootRef}>
      {loading ? (
        <div style={{ height: "100%", display: "grid", placeItems: "center" }}><Spinner /></div>
      ) : items.length === 0 ? (
        <div style={{ height: "100%", display: "grid", placeItems: "center" }}>
          <Empty icon="play" title="No clips yet" sub="Be the first to share a clip!">
            <button className="btn lime" style={{ marginTop: 14 }} onClick={() => app.openCreate("clip")}>Create a clip</button>
          </Empty>
        </div>
      ) : (
        items.map((p, i) => (
          <Clip
            key={p.id}
            post={p}
            active={i === safeActive}
            near={Math.abs(i - safeActive) <= 1}
            paused={paused}
            onRemoved={remove}
          />
        ))
      )}
      {hasMore && <div ref={sentinel} style={{ height: 2 }} />}
    </div>
  );
}
