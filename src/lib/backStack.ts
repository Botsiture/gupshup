"use client";

import { useEffect, useRef } from "react";

/**
 * Shared single-step back stack for modal-like UI (menus, sheets, hub screens, chat
 * threads, profile tabs...).
 *
 * While any layer is open there is exactly ONE extra browser-history entry (the "trap").
 * A back press (browser button, Android gesture, Escape) lands on the previous entry and
 * closes just the top layer — never the whole stack and never the app. If layers remain
 * after that close, a fresh trap entry is pushed, so the next back closes the next layer.
 * Programmatic closes only pop the trap when the last layer closes, so nested layers that
 * open in the same click (menu -> settings screen) can never leave stale entries behind.
 */

type Layer = { key: string; onBack: () => void };

const layers: Layer[] = [];
let seq = 0;
let installed = false;
let trapId: string | null = null;
let releaseTimer: number | null = null;
let suppressPops = 0;

function nextId(prefix: string) {
  return `${prefix}-${++seq}-${Date.now().toString(36)}`;
}

function readTrapId(): string | null {
  if (typeof window === "undefined") return null;
  const state = window.history.state;
  if (!state || typeof state !== "object") return null;
  const id = (state as Record<string, unknown>).__pixoraTrap;
  return typeof id === "string" ? id : null;
}

function armTrap() {
  if (typeof window === "undefined") return;
  if (releaseTimer !== null) {
    window.clearTimeout(releaseTimer);
    releaseTimer = null;
  }
  if (layers.length === 0) return;
  if (trapId && readTrapId() === trapId) return;
  trapId = nextId("pxt");
  const base =
    window.history.state && typeof window.history.state === "object"
      ? { ...(window.history.state as Record<string, unknown>) }
      : {};
  base.__pixoraTrap = trapId;
  window.history.pushState(base, "", window.location.href);
}

function releaseTrap() {
  if (typeof window === "undefined" || !trapId || releaseTimer !== null) return;
  const id = trapId;
  releaseTimer = window.setTimeout(() => {
    releaseTimer = null;
    if (typeof window === "undefined") return;
    // A layer opened again (or navigation replaced our entry) — keep/reuse the trap.
    if (layers.length > 0) {
      if (trapId && readTrapId() !== trapId) armTrap();
      return;
    }
    if (readTrapId() !== id) {
      trapId = null;
      return;
    }
    trapId = null;
    suppressPops += 1;
    window.history.back();
  }, 0);
}

function ensureListener() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("popstate", () => {
    // Our own programmatic pop of the trap entry (last layer closed via UI).
    if (suppressPops > 0) {
      suppressPops -= 1;
      if (layers.length > 0) armTrap();
      return;
    }
    // Landed on our own trap entry (forward navigation): nothing to close.
    if (trapId && readTrapId() === trapId) return;
    trapId = null;
    if (releaseTimer !== null) {
      window.clearTimeout(releaseTimer);
      releaseTimer = null;
    }
    if (layers.length === 0) return;
    const layer = layers.pop()!;
    try {
      layer.onBack();
    } catch {
      // A layer that already unmounted is fine.
    }
    // Remaining layers stay protected by a fresh trap entry for the next back press.
    if (layers.length > 0) armTrap();
  });
}

/** Push one layer. Returns a key used to close it again (or ignore). */
export function pushBackLayer(onBack: () => void): string {
  if (typeof window === "undefined") return "";
  ensureListener();
  const key = nextId("pxl");
  layers.push({ key, onBack });
  armTrap();
  return key;
}

/** Close a layer programmatically (X button, choosing an item, etc.). */
export function closeBackLayer(key: string) {
  if (!key) return;
  const idx = layers.findIndex((l) => l.key === key);
  if (idx < 0) return;
  layers.splice(idx, 1);
  if (layers.length === 0) releaseTrap();
  else if (trapId && readTrapId() !== trapId) armTrap();
}

/** Hook form: while `active` is true, back closes this layer first. */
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
