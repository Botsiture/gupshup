/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./client";

type InfiniteCacheEntry = { items: any[]; next: number | null; meta: any; updatedAt: number };
const infiniteCache = new Map<string, InfiniteCacheEntry>();
function saveInfiniteCache(path: string, entry: InfiniteCacheEntry) {
  infiniteCache.delete(path);
  infiniteCache.set(path, entry);
  while (infiniteCache.size > 20) infiniteCache.delete(infiniteCache.keys().next().value!);
}

type ListState<T> = { path: string | null; items: T[]; next: number | null; meta: any; loading: boolean; error: string };
function viewFor<T>(path: string | null): ListState<T> {
  const cached = path ? infiniteCache.get(path) : undefined;
  return {
    path,
    items: (cached?.items as T[] | undefined) ?? [],
    next: cached?.next ?? null,
    meta: cached?.meta ?? null,
    loading: !!path && !cached,
    error: "",
  };
}

/** Cursor/offset paginated list with IntersectionObserver based infinite scroll. */
export function useInfinite<T = any>(path: string | null, root = "#view") {
  const [state, setState] = useState<ListState<T>>(() => viewFor<T>(path));
  const view = state.path === path ? state : viewFor<T>(path);
  const sentinel = useRef<HTMLDivElement>(null);
  const req = useRef(0);
  const busy = useRef(false);

  const reload = useCallback(async () => {
    if (!path) return;
    const id = ++req.current;
    busy.current = true;
    try {
      const d = await api(path);
      if (id !== req.current) return;
      const freshItems = (d.items ?? []) as T[];
      const freshNext = (d.next ?? null) as number | null;
      setState({ path, items: freshItems, next: freshNext, meta: d, loading: false, error: "" });
      saveInfiniteCache(path, { items: freshItems, next: freshNext, meta: d, updatedAt: Date.now() });
    } catch (e: any) {
      if (id === req.current) {
        setState((prev) =>
          prev.path === path
            ? { ...prev, loading: false, error: e.message }
            : { ...viewFor<T>(path), loading: false, error: e.message },
        );
      }
    } finally {
      if (id === req.current) busy.current = false;
    }
  }, [path]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const setItems = useCallback(
    (updater: T[] | ((prev: T[]) => T[])) => {
      setState((prev) => {
        if (prev.path !== path) return prev;
        const nextItems = typeof updater === "function" ? (updater as (prev: T[]) => T[])(prev.items) : updater;
        const cached = infiniteCache.get(path!);
        saveInfiniteCache(path!, { items: nextItems, next: prev.next, meta: cached?.meta ?? null, updatedAt: Date.now() });
        return { ...prev, items: nextItems };
      });
    },
    [path],
  );

  const more = useCallback(async () => {
    if (!path || view.next == null || busy.current) return;
    const cursor = view.next;
    busy.current = true;
    const id = req.current;
    try {
      const d = await api(path + (path.includes("?") ? "&" : "?") + "cursor=" + cursor);
      if (id !== req.current) return;
      setState((prev) => {
        if (prev.path !== path) return prev;
        const merged = [...prev.items, ...((d.items ?? []) as T[])];
        const next = (d.next ?? null) as number | null;
        const cached = infiniteCache.get(path);
        saveInfiniteCache(path, { items: merged, next, meta: cached?.meta ?? null, updatedAt: Date.now() });
        return { ...prev, items: merged, next };
      });
    } catch {
      /* ignore */
    } finally {
      busy.current = false;
    }
  }, [path, view.next]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || view.next == null) return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && more(), { root: document.querySelector(root), rootMargin: "700px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [view.next, more, root, view.items.length]);

  return { items: view.items, setItems, meta: view.meta, loading: view.loading, error: view.error, sentinel, reload, hasMore: view.next != null };
}

export function useEvent(name: string, fn: () => void) {
  const ref = useRef(fn);
  useEffect(() => {
    ref.current = fn;
  });
  useEffect(() => {
    const h = () => ref.current();
    window.addEventListener(name, h);
    return () => window.removeEventListener(name, h);
  }, [name]);
}
