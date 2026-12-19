"use client";
import Link from "next/link";
import { memo, useEffect, useRef, useState } from "react";
import { api, compact } from "@/lib/client";
import { useEvent, useInfinite } from "@/lib/hooks";
import type { PostDTO } from "@/lib/types";
import { useApp } from "@/components/app";
import { usePostActions } from "@/components/PostCard";
import { Avatar, Empty, Icon, Rich, Spinner, VB } from "@/components/ui";

const Clip = memo(function Clip({ post, onRemoved }: { post: PostDTO; onRemoved: (id: number) => void }) {
  const { p, like, save, mine, openMenu, modals, app } = usePostActions(post, () => onRemoved(post.id));
  const { muted, toggleMute } = app;
  const wrap = useRef<HTMLDivElement>(null);
  const vid = useRef<HTMLVideoElement>(null);
  const bar = useRef<HTMLElement>(null);
  const [flash, setFlash] = useState<"play" | "pause" | null>(null);
  const [burst, setBurst] = useState(0);
  const [buffering, setBuffering] = useState(true);
  const [mediaError, setMediaError] = useState(false);
  const last = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inView = useRef(false);
  const [rel, setRel] = useState(post.rel);

  useEffect(() => {
    const v = vid.current;
    const el = wrap.current;
    const root = el?.closest(".clips");
    if (!v || !el || !root) return;
    inView.current = false;
    const playIfVisible = () => {
      if (inView.current && !document.hidden && v.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        v.play().catch(() => {});
      }
    };
    // Buffer the adjacent clip before it reaches the snap position.
    const preloadObserver = new IntersectionObserver(([entry]) => {
      // Data saver skips buffering the next clip until it is actually on screen.
      if (document.documentElement.classList.contains("data-saver")) return;
      if (entry.isIntersecting) {
        v.preload = "auto";
        if (v.readyState === HTMLMediaElement.HAVE_NOTHING) v.load();
      } else if (!inView.current) {
        v.preload = "none";
      }
    }, { root, rootMargin: "100% 0px", threshold: 0 });
    const playObserver = new IntersectionObserver(
      ([entry]) => {
        inView.current = entry.isIntersecting && entry.intersectionRatio >= 0.65;
        if (inView.current) {
          v.preload = "auto";
          if (v.readyState === HTMLMediaElement.HAVE_NOTHING) v.load();
          playIfVisible();
        } else {
          v.pause();
          if (v.readyState > 0) v.currentTime = 0;
        }
      },
      { root, threshold: [0, 0.65, 1] },
    );
    const onReady = () => playIfVisible();
    const onVisibility = () => {
      if (document.hidden) v.pause();
      else playIfVisible();
    };
    preloadObserver.observe(el);
    playObserver.observe(el);
    v.addEventListener("canplay", onReady);
    v.addEventListener("loadeddata", onReady);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      preloadObserver.disconnect();
      playObserver.disconnect();
      v.removeEventListener("canplay", onReady);
      v.removeEventListener("loadeddata", onReady);
      document.removeEventListener("visibilitychange", onVisibility);
      v.pause();
    };
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (vid.current) vid.current.muted = muted;
  }, [muted]);

  // Some Android browsers forward hardware media-volume keys to the page.
  // Support them when the browser exposes the event; the in-page sound control
  // and first video tap remain the reliable fallbacks when Android consumes it.
  useEffect(() => {
    const volumeUp = (event: KeyboardEvent) => {
      if (event.key !== "AudioVolumeUp" && event.key !== "VolumeUp" && event.keyCode !== 175) return;
      // Only the clip currently on screen reacts; otherwise every mounted
      // clip toggles the shared mute state on the same key press.
      if (!inView.current) return;
      const video = vid.current;
      if (!video || (!muted && !video.muted)) return;
      video.muted = false;
      if (muted) toggleMute();
      video.play().catch(() => {});
    };
    window.addEventListener("keydown", volumeUp);
    return () => window.removeEventListener("keydown", volumeUp);
  }, [muted, toggleMute]);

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
    <div className="clip">
      <div className="cv" ref={wrap}>
        <video
          ref={vid}
          src={m?.url}
          loop
          playsInline
          muted={muted}
          preload="none"
          draggable={false}
          onContextMenu={(e) => e.preventDefault()}
          onClick={tap}
          onPlaying={() => { setBuffering(false); setMediaError(false); }}
          onCanPlay={() => setBuffering(false)}
          onWaiting={() => setBuffering(true)}
          onStalled={() => setBuffering(true)}
          onError={() => { setBuffering(false); setMediaError(true); }}
          onTimeUpdate={(e) => {
            const v = e.currentTarget;
            if (bar.current && v.duration) bar.current.style.width = (v.currentTime / v.duration) * 100 + "%";
          }}
        />
        {buffering && !mediaError && <div className="clip-loading" aria-label="Loading video"><Spinner /></div>}
        {mediaError && <button className="clip-retry" onClick={() => { const v = vid.current; if (!v) return; setMediaError(false); setBuffering(true); v.load(); v.play().catch(() => setMediaError(true)); }}>Tap to retry video</button>}
        <div className="shade" />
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
                onClick={async () => {
                  const d = await api<{ rel: PostDTO["rel"] }>(`/users/${p.username}/follow`, { body: { on: true } }).catch(() => null);
                  if (d) setRel(d.rel);
                }}
              >
                Follow
              </button>
            )}
          </div>
          {p.caption && <p><Rich text={p.caption} /></p>}
          {p.location && <p style={{ opacity: 0.8, fontSize: 12 }}><Icon n="pin" size={12} style={{ verticalAlign: -1 }} /> {p.location}</p>}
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
          <button className="act" aria-label="Comments" onClick={() => app.openPost(p.id)}>
            <Icon n="comment" />
            <span>{compact(p.commentCount)}</span>
          </button>
          <button className="act" aria-label="Share" onClick={() => app.share(p.id)}>
            <Icon n="send" />
          </button>
          <button className={"act" + (p.saved ? " saved" : "")} aria-label="Save" onClick={save}>
            <Icon n="bookmark" />
          </button>
          <button className="act" aria-label="More options" onClick={openMenu}>
            <Icon n="more" />
          </button>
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
  return (
    <div className="clips" style={{ position: "relative" }}>
      {loading ? (
        <div style={{ height: "100%", display: "grid", placeItems: "center" }}><Spinner /></div>
      ) : items.length === 0 ? (
        <div style={{ height: "100%", display: "grid", placeItems: "center" }}>
          <Empty icon="play" title="No clips yet" sub="Be the first to share a clip!">
            <button className="btn lime" style={{ marginTop: 14 }} onClick={() => app.openCreate("clip")}>Create a clip</button>
          </Empty>
        </div>
      ) : (
        items.map((p) => <Clip key={p.id} post={p} onRemoved={(id) => setItems((l) => l.filter((x) => x.id !== id))} />)
      )}
      {hasMore && <div ref={sentinel} style={{ height: 2 }} />}
    </div>
  );
}
