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

/** Cursor/offset paginated list with IntersectionObserver based infinite scroll. */
export function useInfinite<T = any>(path: string | null, root = "#view") {
  const [items, setItems] = useState<T[]>(() => (path ? (infiniteCache.get(path)?.items as T[] | undefined) : undefined) ?? []);
  const [meta, setMeta] = useState<any>(() => path ? infiniteCache.get(path)?.meta ?? null : null);
  const [next, setNext] = useState<number | null>(() => path ? infiniteCache.get(path)?.next ?? null : null);
  const [loading, setLoading] = useState(!!path && !infiniteCache.has(path));
  const [error, setError] = useState("");
  const sentinel = useRef<HTMLDivElement>(null);
  const req = useRef(0);
  const busy = useRef(false);

  const url = (cursor?: number | null) => path! + (cursor != null ? (path!.includes("?") ? "&" : "?") + "cursor=" + cursor : "");

  const reload = useCallback(async () => {
    if (!path) return;
    const id = ++req.current;
    busy.current = true;
    try {
      const d = await api(url());
      if (id !== req.current) return;
      const freshItems = d.items ?? [];
      const freshNext = d.next ?? null;
      setItems(freshItems);
      setNext(freshNext);
      setMeta(d);
      saveInfiniteCache(path, { items: freshItems, next: freshNext, meta: d, updatedAt: Date.now() });
      setError("");
    } catch (e: any) {
      if (id === req.current) setError(e.message);
    } finally {
      if (id === req.current) {
        setLoading(false);
        busy.current = false;
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  useEffect(() => {
    const cached = path ? infiniteCache.get(path) : undefined;
    setItems((cached?.items as T[] | undefined) ?? []);
    setNext(cached?.next ?? null);
    setMeta(cached?.meta ?? null);
    setError("");
    setLoading(!!path && !cached);
    reload();
  }, [path, reload]);

  const more = useCallback(async () => {
    if (!path || next == null || busy.current) return;
    busy.current = true;
    const id = req.current;
    try {
      const d = await api(url(next));
      if (id !== req.current) return;
      setItems((p) => {
        const merged = [...p, ...(d.items ?? [])];
        const cached = infiniteCache.get(path);
        saveInfiniteCache(path, { items: merged, next: d.next ?? null, meta: cached?.meta ?? null, updatedAt: Date.now() });
        return merged;
      });
      setNext(d.next ?? null);
    } catch {
      /* ignore */
    } finally {
      busy.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, next]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || next == null) return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && more(), { root: document.querySelector(root), rootMargin: "700px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [next, more, root, items.length]);

  return { items, setItems, meta, loading, error, sentinel, reload, hasMore: next != null };
}

export function useEvent(name: string, fn: () => void) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    const h = () => ref.current();
    window.addEventListener(name, h);
    return () => window.removeEventListener(name, h);
  }, [name]);
}
