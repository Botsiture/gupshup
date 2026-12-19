"use client";

import { useEffect, useRef } from "react";

/**
 * A tiny shared back-stack for modal-like UI (menus, sheets, hub screens, chat threads,
 * profile tabs...). Every open layer adds one browser-history entry, so the browser back
 * button / Android hardware back closes just the top layer instead of leaving the app.
 */

type Layer = { key: string; href: string; onBack: () => void };

const layers: Layer[] = [];
let seq = 0;
let installed = false;
let skipTimer: number | null = null;

function readKeys(): string[] {
  if (typeof window === "undefined") return [];
  const state = window.history.state;
  if (!state || typeof state !== "object") return [];
  const raw = (state as Record<string, unknown>).__pixoraLayers;
  return Array.isArray(raw) ? raw.filter((k): k is string => typeof k === "string") : [];
}

function scheduleSkipStale() {
  if (typeof window === "undefined" || skipTimer !== null) return;
  skipTimer = window.setTimeout(() => {
    skipTimer = null;
    if (typeof window === "undefined") return;
    const keys = readKeys();
    const active = new Set(layers.map((l) => l.key));
    if (keys.length > 0 && keys.some((k) => !active.has(k))) {
      window.history.back();
    }
  }, 0);
}

function ensureListener() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("popstate", () => {
    const keys = readKeys();
    const keySet = new Set(keys);
    const closing: Layer[] = [];
    for (let i = layers.length - 1; i >= 0; i--) {
      if (!keySet.has(layers[i].key)) closing.push(layers[i]);
    }
    for (const layer of closing) {
      const idx = layers.findIndex((l) => l.key === layer.key);
      if (idx >= 0) layers.splice(idx, 1);
    }
    for (const layer of closing) {
      try {
        layer.onBack();
      } catch {
        // A layer that already unmounted is fine.
      }
    }
    const active = new Set(layers.map((l) => l.key));
    if (keys.some((k) => !active.has(k))) scheduleSkipStale();
  });
}

/** Push one history entry for an open layer. Returns a key used to close it again. */
export function pushBackLayer(onBack: () => void): string {
  if (typeof window === "undefined") return "";
  ensureListener();
  const key = `pxl-${++seq}-${Date.now().toString(36)}`;
  layers.push({ key, href: window.location.href, onBack });
  const base = window.history.state && typeof window.history.state === "object" ? { ...(window.history.state as Record<string, unknown>) } : {};
  base.__pixoraLayers = layers.map((l) => l.key);
  window.history.pushState(base, "", window.location.href);
  return key;
}

/** Close a layer programmatically (X button, choosing an item, etc.) and consume its entry. */
export function closeBackLayer(key: string) {
  if (!key) return;
  const idx = layers.findIndex((l) => l.key === key);
  if (idx < 0) return;
  const [layer] = layers.splice(idx, 1);
  if (typeof window === "undefined") return;
  const keys = readKeys();
  if (!keys.includes(key)) return;
  // Only the entry on top can be popped. If a newer layer replaced this one in the same
  // click (menu -> settings hub), its entry stays below and is skipped on the next back.
  if (keys[keys.length - 1] !== key) return;
  window.setTimeout(() => {
    if (typeof window === "undefined") return;
    if (window.location.href !== layer.href) return;
    if (layers.some((l) => l.key === key)) return;
    const nowKeys = readKeys();
    if (nowKeys[nowKeys.length - 1] !== key) return;
    window.history.back();
  }, 0);
}

/** Hook form: while `active` is true, one history entry exists and back calls `onBack`. */
export function useBackLayer(active: boolean, onBack: () => void) {
  const onBackRef = useRef(onBack);
  useEffect(() => {
    onBackRef.current = onBack;
  }, [onBack]);
  useEffect(() => {
    if (!active) return;
    const key = pushBackLayer(() => onBackRef.current());
    return () => closeBackLayer(key);
  }, [active]);
}
