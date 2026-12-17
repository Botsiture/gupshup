"use client";
import { useEffect, useLayoutEffect, useRef, type ElementType, type ReactNode } from "react";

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
  const activeRef = useRef(activeKey);
  activeRef.current = activeKey;
  const Tag = as as ElementType;

  const find = () =>
    activeRef.current && box.current
      ? box.current.querySelector<HTMLElement>(`[data-k="${activeRef.current.replace(/"/g, '\\"')}"]`)
      : null;

  const sync = (animate: boolean) => {
    const parent = box.current;
    const indicator = pill.current;
    const target = find();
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
  };

  useLayoutEffect(() => {
    sync(shown.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey]);

  useEffect(() => {
    const parent = box.current;
    if (!parent) return;
    const observer = new ResizeObserver(() => sync(false));
    observer.observe(parent);
    window.addEventListener("resize", onResize);
    function onResize() { sync(false); }
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", onResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Tag ref={box} className={className} aria-label={label}>
      <i className="pill" ref={pill} />
      {children}
    </Tag>
  );
}
