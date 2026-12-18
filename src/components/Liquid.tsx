"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, type ElementType, type ReactNode } from "react";

type Position = { left: number; top: number; width: number; height: number };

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
  const Tag = as as ElementType;

  const sync = useCallback((animate: boolean, key: string | null) => {
    const parent = box.current;
    const indicator = pill.current;
    const target =
      key && parent ? parent.querySelector<HTMLElement>(`[data-k="${key.replace(/"/g, '\\"')}"]`) : null;
    if (!parent || !indicator || !target) {
      indicator?.classList.remove("on", "mv");
      shown.current = false;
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
    const move = animate && shown.current && !reduce;

    indicator.classList.toggle("mv", move);
    if (!move) {
      indicator.style.transition = "none";
      indicator.style.left = next.left + "px";
      indicator.style.top = next.top + "px";
      indicator.style.width = next.width + "px";
      indicator.style.height = next.height + "px";
      void indicator.offsetWidth;
      indicator.style.removeProperty("transition");
    } else {
      indicator.style.left = next.left + "px";
      indicator.style.top = next.top + "px";
      indicator.style.width = next.width + "px";
      indicator.style.height = next.height + "px";
    }
    indicator.classList.add("on");
    shown.current = true;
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
    };
  }, [sync]);

  return (
    <Tag ref={box} className={className} aria-label={label}>
      <i className="pill" ref={pill} />
      {children}
    </Tag>
  );
}
