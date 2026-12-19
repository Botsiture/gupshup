"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, type ElementType, type ReactNode } from "react";

type Position = { left: number; top: number; width: number; height: number };

/**
 * Segmented / tab-bar highlight that slides between its options.
 * The motion follows "Stretch and Squash" (Tip 1): the pill stretches along the direction it
 * travels (1.4, .9), squashes to settle (.86, 1.1) and relaxes to 1, over 460ms ease-in-out.
 */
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
  const shown = useRef(false);
  const keyRef = useRef(activeKey);
  const prev = useRef<Position | null>(null);
  const anim = useRef<Animation | null>(null);
  const Tag = as as ElementType;

  const sync = useCallback((animate: boolean, key: string | null) => {
    const parent = box.current;
    const indicator = pill.current;
    const target =
      key && parent ? parent.querySelector<HTMLElement>(`[data-k="${key.replace(/"/g, '\\"')}"]`) : null;
    if (!parent || !indicator || !target) {
      anim.current?.cancel();
      anim.current = null;
      indicator?.classList.remove("on", "mv");
      shown.current = false;
      prev.current = null;
      return;
    }

    const parentRect = parent.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const next: Position = {
      left: Math.round(targetRect.left - parentRect.left - parent.clientLeft + parent.scrollLeft),
      top: Math.round(targetRect.top - parentRect.top - parent.clientTop + parent.scrollTop),
      width: Math.round(targetRect.width),
      height: Math.round(targetRect.height),
    };
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.classList.contains("calm");
    const from = prev.current;
    const move = animate && shown.current && !!from && !reduce &&
      (from.left !== next.left || from.top !== next.top || from.width !== next.width || from.height !== next.height);

    anim.current?.cancel();
    anim.current = null;
    // The pill always sits on the target box; the travel is drawn with one transform animation.
    indicator.style.left = next.left + "px";
    indicator.style.top = next.top + "px";
    indicator.style.width = next.width + "px";
    indicator.style.height = next.height + "px";

    if (move && from) {
      const dx = from.left - next.left;
      const dy = from.top - next.top;
      const sx0 = from.width / next.width;
      const sy0 = from.height / next.height;
      const horizontal = Math.abs(dx) >= Math.abs(dy);
      const [sx1, sy1] = horizontal ? [1.4, 0.9] : [0.9, 1.4];
      const [sx2, sy2] = horizontal ? [0.86, 1.1] : [1.1, 0.86];
      indicator.classList.add("mv");
      try {
        const a = indicator.animate(
          [
            { transform: `translate(${dx}px, ${dy}px) scale(${sx0}, ${sy0})`, offset: 0 },
            { transform: `translate(${dx * 0.5}px, ${dy * 0.5}px) scale(${sx1}, ${sy1})`, offset: 0.5 },
            { transform: "translate(0px, 0px) scale(" + sx2 + ", " + sy2 + ")", offset: 0.85 },
            { transform: "translate(0px, 0px) scale(1, 1)", offset: 1 },
          ],
          { duration: 460, easing: "ease-in-out" },
        );
        anim.current = a;
        const clear = () => {
          if (anim.current === a) anim.current = null;
          indicator.classList.remove("mv");
        };
        a.onfinish = clear;
        a.oncancel = clear;
      } catch {
        indicator.classList.remove("mv");
      }
    } else {
      indicator.classList.remove("mv");
    }

    indicator.classList.add("on");
    shown.current = true;
    prev.current = next;
  }, []);

  useLayoutEffect(() => {
    keyRef.current = activeKey;
    sync(shown.current, activeKey);
  }, [activeKey, sync]);

  useEffect(() => {
    const parent = box.current;
    if (!parent) return;
    let raf = 0;
    const reSync = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => sync(false, keyRef.current));
    };
    const observer = new ResizeObserver(reSync);
    observer.observe(parent);
    window.addEventListener("resize", reSync);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener("resize", reSync);
      anim.current?.cancel();
    };
  }, [sync]);

  return (
    <Tag ref={box} className={className} aria-label={label}>
      <i className="pill" ref={pill} />
      {children}
    </Tag>
  );
}
