"use client";
import Link from "next/link";
import { createPortal } from "react-dom";
import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { api, FILTERS } from "@/lib/client";
import type { Rel } from "@/lib/types";
import { useBackLayer } from "@/lib/backStack";
import { canGather, gatherPage } from "./liquid-glass/glass-gather";
import { useApp } from "./app";

/* ---------- icons ---------- */
const P: Record<string, string> = {
  home: '<path d="M3 11l9-8 9 8v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z"/>',
  explore: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  clips: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M10 9l5 3-5 3z"/>',
  chat: '<path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z"/>',
  bell: '<path d="M6 16V11a6 6 0 0112 0v5l2 2H4zM10 21h4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/>',
  settings: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  heart: '<path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z"/>',
  comment: '<path d="M21 11.5a8.38 8.38 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.38 8.38 0 01-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.38 8.38 0 013.8-.9h.5a8.48 8.48 0 018 8v.5z"/>',
  send: '<path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/>',
  bookmark: '<path d="M19 21l-7-5-7 5V5a2 2 0 012-2h10a2 2 0 012 2z"/>',
  more: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  volume: '<path d="M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 010 7M19 5a9.5 9.5 0 010 14"/>',
  mute: '<path d="M11 5L6 9H2v6h4l5 4zM22 9l-6 6M16 9l6 6"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>',
  play: '<path d="M7 4l13 8-13 8z"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  at: '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 006 0v-1a10 10 0 10-3.9 7.9"/>',
  layers: '<path d="M12 2l10 5-10 5L2 7zM2 12l10 5 10-5M2 17l10 5 10-5"/>',
  smile: '<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/>',
  check: '<path d="M5 12l5 5L20 7"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  link: '<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/>',
  logout: '<path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  pin: '<path d="M12 21s7-6.2 7-11a7 7 0 10-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  camera: '<path d="M3 8a2 2 0 012-2h2l2-2h6l2 2h2a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><circle cx="12" cy="13" r="4"/>',
  type: '<path d="M4 7V4h16v3M9 20h6M12 4v16"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6z"/>',
  alert: '<path d="M12 3l10 18H2z"/><path d="M12 9v5M12 18h.01"/>',
  sparkles: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l1 2.5 2.5 1-2.5 1L19 22l-1-2.5-2.5-1 2.5-1z"/>',
  tag: '<path d="M20 13l-7 7-10-10V3h7z"/><circle cx="7.5" cy="7.5" r="1"/>',
  block: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  reply: '<path d="M9 17l-5-5 5-5M4 12h9a6 6 0 016 6v1"/>',
  phone: '<path d="M22 16.92v3a2 2 0 01-2.18 2 19.8 19.8 0 01-8.63-3.07 19.5 19.5 0 01-6-6A19.8 19.8 0 012.12 4.2 2 2 0 014.11 2h3a2 2 0 012 1.72l.45 3.12a2 2 0 01-.57 1.7L7.1 10.43a16 16 0 006 6l1.9-1.9a2 2 0 011.7-.57l3.12.45a2 2 0 011.72 2z"/>',
  "video-call": '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3z"/>',
  "chevron-down": '<path d="M6 9l6 6 6-6"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  crop: '<path d="M6 2v14a2 2 0 002 2h14M2 6h14a2 2 0 012 2v14"/>',
  video: '<rect x="3" y="5" width="13" height="14" rx="3"/><path d="M16 10l5-3v10l-5-3z"/>',
  "chevron-right": '<path d="M9 6l6 6-6 6"/>',
  star: '<path d="M12 3l2.8 5.9 6.2.8-4.6 4.3 1.2 6.2L12 17.2 6.4 20.2l1.2-6.2L3 9.7l6.2-.8z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  download: '<path d="M12 3v12M7 11l5 5 5-5M4 20h16"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  archive: '<rect x="3" y="4" width="18" height="4" rx="1.5"/><path d="M5 8v11a1 1 0 001 1h12a1 1 0 001-1V8M10 12h4"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20a7 7 0 0114 0M16 5.2a3.5 3.5 0 010 6.6M18 14.3a5.5 5.5 0 013.5 5.7"/>',
  "user-plus": '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0114 0M19 8v6M16 11h6"/>',
  "heart-off": '<path d="M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 00-7.8 7.8l1.1 1.1L12 21.2l7.8-7.8M3 3l18 18"/>',
  "eye-off": '<path d="M2 12s4-7 10-7c2.2 0 4.2.8 5.8 2M22 12s-4 7-10 7c-2.2 0-4.2-.8-5.8-2"/><path d="M9.9 9.9a3 3 0 004.2 4.2M3 3l18 18"/>',
  sliders: '<path d="M4 6h10M18 6h2M4 12h2M10 12h10M4 18h6M14 18h6"/><circle cx="16" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="12" cy="18" r="2"/>',
  accessibility: '<circle cx="12" cy="4.5" r="1.8"/><path d="M4 8l8 1 8-1M12 9v5M12 14l-3 7M12 14l3 7"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 4 5.7 4 9s-1.5 6.4-4 9c-2.5-2.6-4-5.7-4-9s1.5-6.4 4-9z"/>',
  signal: '<path d="M4 20v-4M9 20v-8M14 20V8M19 20V4"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
};

export function Icon({ n, size, fill, className, style }: { n: string; size?: number; fill?: boolean; className?: string; style?: CSSProperties }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={fill ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
      aria-hidden
      dangerouslySetInnerHTML={{ __html: P[n] ?? "" }}
    />
  );
}

/* ---------- avatar ---------- */
const PAL = ["#ffb48a", "#5fe3c0", "#a99bff", "#e9d35a", "#6bb7ff", "#f4a6c8", "#c6f432", "#ffa640"];
export const colorOf = (s: string) => PAL[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % PAL.length];

type AvatarImgState = { src: string; loaded: boolean; attempt: number; failed: boolean };
const EMPTY_AVATAR_STATE: AvatarImgState = { src: "", loaded: false, attempt: 0, failed: false };

export function Avatar({ u, size = 40, ring }: { u: { avatarUrl: string | null; username: string; name?: string }; size?: number; ring?: "new" | "seen" | "cf" | null }) {
  const src = (u.avatarUrl || "").trim();
  const [stored, setStored] = useState<AvatarImgState>(EMPTY_AVATAR_STATE);
  const state = stored.src === src ? stored : { ...EMPTY_AVATAR_STATE, src };
  const imgRef = useRef<HTMLImageElement | null>(null);
  const retryTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (retryTimer.current) window.clearTimeout(retryTimer.current);
    },
    [src],
  );

  const attemptSrc = state.attempt ? `${src}${src.includes("?") ? "&" : "?"}pixora_retry=${state.attempt}` : src;
  const showImg = !!src && !state.failed;

  // A cached or server-rendered image can finish before React attaches onLoad,
  // which used to leave the photo stuck at opacity 0. Check on mount as well.
  useEffect(() => {
    const img = imgRef.current;
    if (!img || !showImg || state.loaded) return;
    if (img.complete && img.naturalWidth > 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStored({ src, loaded: true, attempt: state.attempt, failed: false });
    }
  }, [attemptSrc, showImg, state.loaded, state.attempt, src]);

  const inner = size - (ring ? 10 : 0);
  const st = { "--s": inner + "px", "--c": colorOf(u.username) } as CSSProperties;

  // The initials sit under the photo, so a colored circle with letters shows
  // at once and the photo fades in over it as soon as it has decoded.
  const el = (
    <span className="av" style={st}>
      <span className="av-initials">{(u.name || u.username).trim().slice(0, 2).toUpperCase()}</span>
      {showImg && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={imgRef}
          className="av-img"
          src={attemptSrc}
          alt=""
          decoding="async"
          loading="eager"
          referrerPolicy="no-referrer"
          style={{ opacity: state.loaded ? 1 : 0 }}
          onLoad={() => setStored({ src, loaded: true, attempt: state.attempt, failed: false })}
          onError={() => {
            if (state.attempt < 2) {
              if (retryTimer.current) window.clearTimeout(retryTimer.current);
              retryTimer.current = window.setTimeout(() => {
                setStored((prev) => {
                  const base = prev.src === src ? prev : { ...EMPTY_AVATAR_STATE, src };
                  return { src, loaded: false, attempt: base.attempt + 1, failed: false };
                });
              }, 500 * (state.attempt + 1));
            } else {
              setStored({ src, loaded: false, attempt: state.attempt, failed: true });
            }
          }}
        />
      )}
    </span>
  );
  if (!ring) return el;
  return <span className={"avr" + (ring === "new" ? " new" : ring === "cf" ? " cf" : "")}>{el}</span>;
}

export const VB = ({ show }: { show?: boolean }) => (show ? <i className="vb" title="Verified"><Icon n="check" size={9} /></i> : null);

/* ---------- modal ---------- */
export function Modal({ children, onClose, width = 520, title, className }: { children: ReactNode; onClose: () => void; width?: number; title?: ReactNode; className?: string }) {
  useBackLayer(true, onClose);
  const modRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onCloseRef.current();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  // Mobile bottom sheets follow the finger: pull down to dismiss, spring back if short.
  useEffect(() => {
    const el = modRef.current;
    if (!el || window.innerWidth > 900) return;
    let startX = 0;
    let startY = 0;
    let dy = 0;
    let startedAt = 0;
    let active = false;
    let dragging = false;
    let scroller: HTMLElement | null = null;
    let closeTimer = 0;
    const onStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) return;
      const touch = event.touches[0];
      const target = event.target as HTMLElement | null;
      if (target?.closest?.("input,textarea,select,[contenteditable='true'],input[type=range]")) return;
      startX = touch.clientX;
      startY = touch.clientY;
      dy = 0;
      startedAt = performance.now();
      active = true;
      dragging = false;
      scroller = null;
      let node: HTMLElement | null = target;
      while (node && node !== el) {
        const overflow = getComputedStyle(node).overflowY;
        if ((overflow === "auto" || overflow === "scroll") && node.scrollHeight > node.clientHeight + 2) {
          scroller = node;
          break;
        }
        node = node.parentElement;
      }
    };
    const onMove = (event: TouchEvent) => {
      if (!active || event.touches.length !== 1) return;
      const touch = event.touches[0];
      const dx = touch.clientX - startX;
      const ddy = touch.clientY - startY;
      if (!dragging) {
        if (Math.abs(ddy) < 8 && Math.abs(dx) < 8) return;
        if (Math.abs(dx) > Math.abs(ddy) || ddy < 0) {
          active = false;
          return;
        }
        if (scroller && scroller.scrollTop > 0) {
          active = false;
          return;
        }
        dragging = true;
        el.classList.add("dragging");
        el.parentElement?.classList.add("dragging");
      }
      event.preventDefault();
      dy = Math.max(0, ddy);
      el.style.transform = `translateY(${dy}px)`;
    };
    const onEnd = () => {
      if (!active) return;
      active = false;
      if (!dragging) return;
      dragging = false;
      el.classList.remove("dragging");
      el.parentElement?.classList.remove("dragging");
      const isClipComments = el.parentElement?.classList.contains("clip-comments-mode") ?? false;
      const elapsed = Math.max(1, performance.now() - startedAt);
      const velocity = dy / elapsed;
      const threshold = isClipComments
        ? (el.offsetHeight || 420) * 0.30
        : Math.min(110, (el.offsetHeight || 420) * 0.16);
      if (dy > threshold || (isClipComments && velocity > 0.6)) {
        el.style.transition = "transform .2s ease-out";
        el.style.transform = "translateY(105%)";
        window.clearTimeout(closeTimer);
        closeTimer = window.setTimeout(() => onCloseRef.current(), 150);
      } else {
        el.style.transition = "transform .3s cubic-bezier(.22,1,.36,1)";
        el.style.transform = "";
        window.setTimeout(() => {
          el.style.transition = "";
        }, 320);
      }
      dy = 0;
    };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd, { passive: true });
    el.addEventListener("touchcancel", onEnd, { passive: true });
    return () => {
      window.clearTimeout(closeTimer);
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, []);
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className={"ov" + (className ? " " + className : "")} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={modRef} className="mod" style={{ "--w": width + "px" } as CSSProperties} role="dialog" aria-modal="true">
        {title !== undefined && (
          <div className="mh">
            <span>{title}</span>
            <button className="xbtn" onClick={onClose} aria-label="Close">
              <Icon n="close" />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel = "Confirm",
  danger = false,
  busy = false,
  onConfirm,
  onClose,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal onClose={busy ? () => {} : onClose} title={title} width={420}>
      <div className="mb">
        <p style={{ color: "var(--tx)", fontSize: 14, lineHeight: 1.55, marginBottom: 18 }}>{message}</p>
        <div className="row" style={{ justifyContent: "flex-end", gap: 8 }}>
          <button className="btn" disabled={busy} onClick={onClose}>Cancel</button>
          <button className={"btn" + (danger ? " red" : " lime")} disabled={busy} onClick={onConfirm}>
            {busy ? "Please wait…" : confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function Menu({ items, onClose }: { items: { label: string; red?: boolean; run: () => void }[]; onClose: () => void }) {
  return (
    <Modal onClose={onClose} width={380}>
      <div className="menu">
        {items.map((it) => (
          <button
            key={it.label}
            className={it.red ? "red" : ""}
            onClick={() => {
              onClose();
              it.run();
            }}
          >
            {it.label}
          </button>
        ))}
        <button onClick={onClose} style={{ color: "var(--mu)" }}>
          Cancel
        </button>
      </div>
    </Modal>
  );
}

/* ---------- small bits ---------- */
export const Spinner = () => <div className="spin" role="status" aria-label="Loading" />;

export function Empty({ em, icon, title, sub, children }: { em?: string; icon?: string; title: string; sub?: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <span className="em">{icon ? <Icon n={icon} size={42} /> : em}</span>
      <b>{title}</b>
      {sub && <p>{sub}</p>}
      {children}
    </div>
  );
}

export function PostSkeleton() {
  return (
    <div className="lite post" style={{ content: "normal" }}>
      <div className="ph">
        <div className="skel" style={{ width: 40, height: 40, borderRadius: "50%" }} />
        <div style={{ flex: 1 }}>
          <div className="skel" style={{ width: 120, height: 12 }} />
          <div className="skel" style={{ width: 70, height: 10, marginTop: 6 }} />
        </div>
      </div>
      <div className="skel" style={{ aspectRatio: "4/5", borderRadius: 0 }} />
      <div style={{ padding: 14 }}>
        <div className="skel" style={{ width: "60%", height: 12 }} />
      </div>
    </div>
  );
}

export function CountUp({ n, d = 0, p = "", s = "" }: { n: number; d?: number; p?: string; s?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const t0 = performance.now();
    let raf = 0;
    const f = (now: number) => {
      const k = Math.min((now - t0) / 1100, 1);
      const v = n * (1 - Math.pow(1 - k, 4));
      if (ref.current) ref.current.textContent = p + v.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d }) + s;
      if (k < 1) raf = requestAnimationFrame(f);
    };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, [n, d, p, s]);
  return <span ref={ref}>{p + n.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d }) + s}</span>;
}

/* ---------- rich text: #tags, @mentions, links ---------- */
export function Rich({ text }: { text: string }) {
  const parts = text.split(/(@[A-Za-z0-9_.]+|#[^\s#@.,!?;:()'"<>]+|https?:\/\/\S+)/g);
  return (
    <>
      {parts.map((p, i) => {
        if (i % 2 === 0) return <Fragment key={i}>{p}</Fragment>;
        if (p[0] === "#") return <Link key={i} className="t" href={`/tag/${encodeURIComponent(p.slice(1).toLowerCase())}`}>{p}</Link>;
        if (p[0] === "@") {
          const trail = /\.+$/.exec(p)?.[0] ?? "";
          const name = p.slice(1, p.length - trail.length);
          return (
            <Fragment key={i}>
              <Link className="t" href={`/${name.toLowerCase()}`}>@{name}</Link>
              {trail}
            </Fragment>
          );
        }
        return <a key={i} className="t" href={p} target="_blank" rel="noopener noreferrer">{p}</a>;
      })}
    </>
  );
}

/* ---------- follow button & success pulse ---------- */
export function dispatchFollow(username: string, rel: Rel, prev: Rel) {
  window.dispatchEvent(new CustomEvent("gs:follow", { detail: { username: username.toLowerCase(), rel, prev } }));
}

/** A neutral white ring that expands from a primary action button (never a coloured page overlay). */
function pulsePoint(origin: Element | { x: number; y: number }) {
  if (origin instanceof Element) {
    const rect = origin.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, target: origin as Element | null };
  }
  return { x: origin.x, y: origin.y, target: null as Element | null };
}

export function successPulse(origin: Element | { x: number; y: number } | null | undefined) {
  if (!origin || typeof document === "undefined") return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("calm")) return;
  const { x, y, target } = pulsePoint(origin);
  const ring = document.createElement("span");
  ring.className = "sxp";
  ring.setAttribute("aria-hidden", "true");
  ring.style.left = x + "px";
  ring.style.top = y + "px";
  document.body.appendChild(ring);
  window.setTimeout(() => ring.remove(), 650);
  const button = (target?.closest?.("button") ?? target) as HTMLElement | null;
  try {
    if (button && typeof button.animate === "function") {
      button.animate(
        [{ transform: "scale(1)" }, { transform: "scale(.95)" }, { transform: "scale(1.06)" }, { transform: "scale(1)" }],
        { duration: 360, easing: "cubic-bezier(.22,1.4,.36,1)" },
      );
    }
  } catch {
    /* older browser without WAAPI: the ring alone plays */
  }
}

/**
 * Success on a big primary action (Follow on a profile, Send on the share sheet): the neutral
 * full-page wave — the page leans towards the button and one uncoloured ripple runs out of it.
 * Falls back to the small ring when WebGL2 or motion is unavailable.
 */
export function actionWave(origin: Element | { x: number; y: number } | null | undefined) {
  if (!origin || typeof document === "undefined") return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("calm")) return;
  const { x, y, target } = pulsePoint(origin);
  const button = (target?.closest?.("button") ?? target) as HTMLElement | null;
  const started = canGather() ? gatherPage({ x, y }, { split: 0, keep: button && button.isConnected ? button : undefined }) : null;
  if (!started) {
    successPulse({ x, y });
    return;
  }
  try {
    if (button && typeof button.animate === "function") {
      button.animate(
        [{ transform: "scale(1)" }, { transform: "scale(.95)" }, { transform: "scale(1.06)" }, { transform: "scale(1)" }],
        { duration: 360, easing: "cubic-bezier(.22,1.4,.36,1)" },
      );
    }
  } catch {
    /* older browser without WAAPI: the wave alone plays */
  }
}

export function FollowBtn({ username, rel, onChange, big }: { username: string; rel: Rel; onChange?: (r: Rel) => void; big?: boolean }) {
  const [r, setR] = useState<Rel>(rel);
  const current = useRef<Rel>(rel);
  const { toast } = useApp();
  useEffect(() => {
    // Keep the button in sync when the parent refreshes the relationship.
    current.current = rel;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setR(rel);
  }, [rel]);
  useEffect(() => {
    const onFollow = (event: Event) => {
      const detail = (event as CustomEvent<{ username: string; rel: Rel }>).detail;
      if (!detail || detail.username !== username.toLowerCase()) return;
      current.current = detail.rel;
      setR(detail.rel);
      onChange?.(detail.rel);
    };
    window.addEventListener("gs:follow", onFollow);
    return () => window.removeEventListener("gs:follow", onFollow);
  }, [username, onChange]);
  const click = () => {
    const prev = current.current;
    const on = prev === "none";
    // Instant optimistic state: no disabled button, no wait spinner.
    const optimistic: Rel = on ? "accepted" : "none";
    current.current = optimistic;
    setR(optimistic);
    onChange?.(optimistic);
    dispatchFollow(username, optimistic, prev);
    api<{ rel: Rel }>(`/users/${encodeURIComponent(username)}/follow`, { body: { on } })
      .then((d) => {
        if (d.rel !== optimistic) {
          current.current = d.rel;
          setR(d.rel);
          onChange?.(d.rel);
          dispatchFollow(username, d.rel, optimistic);
        }
        if (d.rel === "pending") toast("Follow request sent");
      })
      .catch((e) => {
        current.current = prev;
        setR(prev);
        onChange?.(prev);
        dispatchFollow(username, prev, optimistic);
        toast((e as Error).message);
      });
  };
  return (
    <button className={"btn" + (r === "none" ? " lime" : "") + (big ? "" : " sm")} onClick={click}>
      {r === "none" ? "Follow" : r === "pending" ? "Requested" : "Following"}
    </button>
  );
}

/* ---------- video that plays only while on screen ---------- */
export function AutoVideo({ src, filter, className, threshold = 0.6, onView }: { src: string; filter?: string; className?: string; threshold?: number; onView?: (sessionId: string) => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const viewReported = useRef(false);
  const viewSessionId = useRef<string | null>(null);
  const lastVideoTime = useRef(0);
  const { muted } = useApp();
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    let inView = false;
    const playIfVisible = () => {
      if (inView && !document.hidden) v.play().catch(() => {});
    };
    const io = new IntersectionObserver(([e]) => {
      inView = e.isIntersecting && e.intersectionRatio >= threshold;
      if (inView) {
        if (!document.documentElement.classList.contains("data-saver")) v.preload = "auto";
        playIfVisible();
      } else {
        v.pause();
        v.preload = "none";
      }
    }, { threshold: [0, threshold, 1] });
    const onVisibility = () => {
      if (document.hidden) v.pause();
      else playIfVisible();
    };
    const onOverlay = (event: Event) => {
      const opening = !!(event as CustomEvent<boolean>).detail;
      const feedCommentPreview = opening && ((!!v.closest(".post.comment-target") && !!document.querySelector(".ov.comments-mode")) || (!!v.closest(".pd-clip-preview") && !!document.querySelector(".ov.clip-comments-mode")));
      if (opening && !feedCommentPreview) v.pause();
      else playIfVisible();
    };
    io.observe(v);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("gs:overlay", onOverlay);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("gs:overlay", onOverlay);
      v.pause();
    };
  }, [threshold]);
  useEffect(() => {
    if (ref.current) ref.current.muted = muted;
  }, [muted]);
  return (
    <video
      ref={ref}
      className={className}
      src={src}
      muted={muted}
      loop
      playsInline
      preload="none"
      onTimeUpdate={(event) => {
        const video = event.currentTarget;
        if (video.currentTime + 0.5 < lastVideoTime.current) {
          viewReported.current = false;
          viewSessionId.current = null;
        }
        lastVideoTime.current = video.currentTime;
        if (onView && !video.paused && !document.hidden && video.currentTime >= 2.5 && !viewReported.current) {
          viewReported.current = true;
          const sessionId = viewSessionId.current ?? (viewSessionId.current = crypto.randomUUID());
          onView(sessionId);
        }
      }}
      style={filter && filter !== "none" ? { filter: FILTERS[filter]?.css } : undefined}
    />
  );
}
