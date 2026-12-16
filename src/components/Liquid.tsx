"use client";
import { useEffect, useLayoutEffect, useRef, type ElementType, type ReactNode } from "react";

/* The liquid glass pill — same axis-aware stretch/pinch motion as the original UI.
   t = seconds. Leading edge finishes at 0.30s, trailing edge at 0.55s. */
type R = { left: number; right: number; top: number; bottom: number };
const eo = (t: number) => 1 - Math.pow(1 - Math.min(Math.max(t, 0), 1), 3);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function liquidMove(from: R, to: R, t: number, s: "top" | "left", e: "bottom" | "right") {
  const fwd = to[s] > from[s];
  const lead = eo(t / 0.3);
  const trail = eo((t - 0.07) / 0.48);
  const [a, b] = fwd
    ? [mix(from[s], to[s], trail), mix(from[e], to[e], lead)]
    : [mix(from[s], to[s], lead), mix(from[e], to[e], trail)];
  return { a, b, pinch: Math.abs(lead - trail) * 6 };
}

const rect = (b: HTMLElement): R => ({ left: b.offsetLeft, right: b.offsetLeft + b.offsetWidth, top: b.offsetTop, bottom: b.offsetTop + b.offsetHeight });

export function Liquid({
  activeKey,
  className,
  children,
  as = "div",
  label,
}: {
  activeKey: string | null;
  className?: string;
  children: ReactNode;
  as?: "div" | "nav";
  label?: string;
}) {
  const box = useRef<HTMLElement>(null);
  const pill = useRef<HTMLElement>(null);
  const S = useRef<{ last: R | null; raf: number; shown: boolean; busy: boolean }>({ last: null, raf: 0, shown: false, busy: false });
  const Tag = as as ElementType;

  const find = (key: string | null) => (key && box.current ? box.current.querySelector<HTMLElement>(`[data-k="${key.replace(/"/g, '\\"')}"]`) : null);

  const place = (r: R, p = 0) => {
    const el = pill.current;
    const b = box.current;
    if (!el || !b) return;
    S.current.last = { ...r };
    const s = el.style;
    if (getComputedStyle(b).flexDirection.startsWith("row")) {
      s.left = r.left + "px";
      s.width = r.right - r.left + "px";
      s.top = r.top + p + "px";
      s.height = Math.max(0, r.bottom - r.top - p * 2) + "px";
    } else {
      s.top = r.top + "px";
      s.height = r.bottom - r.top + "px";
      s.left = r.left + p + "px";
      s.width = Math.max(0, r.right - r.left - p * 2) + "px";
    }
  };

  useLayoutEffect(() => {
    const p = pill.current;
    const b = box.current;
    if (!p || !b) return;
    const st = S.current;
    cancelAnimationFrame(st.raf);
    st.busy = false;
    const el = find(activeKey);
    if (!el) {
      p.classList.remove("on");
      st.shown = false;
      return;
    }
    const to = rect(el);
    const rm = matchMedia("(prefers-reduced-motion:reduce)").matches || document.documentElement.classList.contains("calm");
    if (!st.shown || !st.last || rm) {
      place(to);
      p.classList.add("on");
      st.shown = true;
      return;
    }
    const from = { ...st.last };
    const row = getComputedStyle(b).flexDirection.startsWith("row");
    const [s, e] = row ? (["left", "right"] as const) : (["top", "bottom"] as const);
    const t0 = performance.now();
    st.busy = true;
    p.classList.add("mv");
    const tick = (now: number) => {
      const t = (now - t0) / 1000;
      const m = liquidMove(from, to, t, s, e);
      if (t < 0.6) {
        place({ ...to, [s]: m.a, [e]: m.b } as R, m.pinch);
        st.raf = requestAnimationFrame(tick);
      } else {
        place(to);
        p.classList.remove("mv");
        st.busy = false;
      }
    };
    st.raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(st.raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey]);

  useEffect(() => {
    const b = box.current;
    if (!b) return;
    const ro = new ResizeObserver(() => {
      const st = S.current;
      if (st.busy || !st.shown) return;
      const el = find(activeKey);
      if (el) place(rect(el));
    });
    ro.observe(b);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey]);

  return (
    <Tag ref={box} className={className} aria-label={label}>
      <i className="pill" ref={pill} />
      {children}
    </Tag>
  );
}
