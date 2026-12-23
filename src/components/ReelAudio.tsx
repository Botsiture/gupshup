"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { useApp } from "./app";

type AudioProps = {
  label?: string;
  owner: string;
  postId: number;
  audioSourcePostId?: number;
  thumbnailUrl?: string | null;
  saved?: boolean;
  mine?: boolean;
  onSave?: () => void;
  onNavigate?: () => void;
};

export function audioName(label: string | undefined, owner: string) {
  return label?.trim() ? label.trim() : `Original audio · ${owner}`;
}

export function audioHref(label: string | undefined, owner: string, postId: number, audioSourcePostId?: number) {
  const key = label?.trim() ? label.trim() : `original:${audioSourcePostId || postId}`;
  return `/audio/${encodeURIComponent(key)}`;
}

export function ReelAudioButton({
  label, owner, postId, audioSourcePostId, thumbnailUrl, saved = false, mine = false, onSave, onNavigate,
}: AudioProps) {
  const app = useApp();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const key = label?.trim() ? label.trim() : `original:${audioSourcePostId || postId}`;

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" || event.key === "Backspace") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const run = async (action: "save" | "not-interested" | "report" | "copy" | "block") => {
    if (busy) return;
    if (action === "save") {
      setOpen(false);
      onSave?.();
      return;
    }
    if (action === "copy") {
      try {
        const url = `${location.origin}/p/${postId}`;
        await navigator.clipboard.writeText(url);
        app.toast("Link copied");
      } catch {
        app.toast("Couldn't copy the link");
      }
      setOpen(false);
      return;
    }
    if (action === "block" && !window.confirm(`Block @${owner}? They will no longer be able to interact with your account.`)) return;
    setBusy(true);
    try {
      if (action === "not-interested") {
        await api(`/posts/${postId}/not-interested`, { body: {} });
        app.toast("We'll show you fewer reels like this");
        window.dispatchEvent(new Event("gs:posted"));
        setOpen(false);
        onNavigate?.();
      } else if (action === "report") {
        await api(`/users/${owner}/report`, { body: { reason: "post:" + postId } });
        app.toast("Report submitted. We'll review it");
        setOpen(false);
      } else if (action === "block") {
        await api(`/users/${owner}/block`, { body: { on: true } });
        app.toast(`@${owner} blocked`);
        window.dispatchEvent(new Event("gs:posted"));
        setOpen(false);
        onNavigate?.();
      }
    } catch (error) {
      app.toast((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ra-menu-wrap" ref={root}>
      <button
        type="button"
        className={"ra-btn" + (open ? " is-open" : "")}
        aria-label={open ? "Close reel options" : `More options for ${audioName(label, owner)}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((value) => !value)}
      >
        <span className="ra-thumb" aria-hidden="true">
          {thumbnailUrl ? <img src={thumbnailUrl} alt="" /> : <svg viewBox="0 0 24 24"><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></svg>}
        </span>
        <span className="ra-menu-lines" aria-hidden="true"><i /><i /><i /></span>
      </button>
      {open && (
        <div className="ra-menu-backdrop" role="presentation" onClick={() => setOpen(false)}>
          <section className="ra-menu-sheet" role="dialog" aria-label="Reel options" onClick={(event) => event.stopPropagation()}>
            <div className="ra-menu-handle" />
            <div className="ra-menu-audio">
              {thumbnailUrl ? <img src={thumbnailUrl} alt="" /> : <span className="ra-menu-fallback">♫</span>}
              <div><b>{audioName(label, owner)}</b><small>Audio · @{owner}</small></div>
            </div>
            <button type="button" disabled={busy} onClick={() => void run("save")}>{saved ? "Remove from saved" : "Save"}</button>
            <button type="button" disabled={busy} onClick={() => void run("not-interested")}>Not interested</button>
            <button type="button" disabled={busy} onClick={() => void run("report")}>Report</button>
            <button type="button" disabled={busy} onClick={() => void run("copy")}>Copy link</button>
            {!mine && <button type="button" className="danger" disabled={busy} onClick={() => void run("block")}>Block</button>}
          </section>
        </div>
      )}
    </div>
  );
}

export function ReelAudioLine({ label, owner, postId, audioSourcePostId, onNavigate }: AudioProps) {
  const name = audioName(label, owner);
  return (
    <Link href={audioHref(label, owner, postId, audioSourcePostId)} onClick={onNavigate} className="clip-sound" aria-label={`Open audio page: ${name}`}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></svg>
      <span className="clip-sound-clip"><span className="clip-sound-track"><span>{name}</span></span></span>
    </Link>
  );
}
