"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Avatar } from "./ui";

const FLIP_MS = 3500;
type AudioProps = { label?: string; owner: string; onNavigate?: () => void };

export function audioName(label: string | undefined, owner: string) {
  return label?.trim() ? label.trim() : `Original audio · ${owner}`;
}

export function audioHref(label: string | undefined, owner: string) {
  const key = label?.trim() ? label.trim() : `original:${owner.toLowerCase()}`;
  return `/audio/${encodeURIComponent(key)}`;
}

export function ReelAudioButton({ label, owner, avatarUrl, active, onNavigate }: AudioProps & { avatarUrl?: string | null; active: boolean }) {
  const [showDisc, setShowDisc] = useState(false);
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setShowDisc((value) => !value), FLIP_MS);
    return () => window.clearInterval(id);
  }, [active]);
  const name = audioName(label, owner);
  return (
    <Link href={audioHref(label, owner)} onClick={onNavigate} className="ra-btn" aria-label={`Open audio page: ${name}`} title={name}>
      <span className={"ra-disc" + (showDisc ? " is-disc" : "")}>
        <span className="ra-face ra-bars" aria-hidden="true"><i /><i /></span>
        <span className="ra-face ra-cover" aria-hidden="true"><span className="ra-spin"><Avatar u={{ avatarUrl: avatarUrl ?? null, username: owner }} size={40} /></span></span>
      </span>
    </Link>
  );
}

export function ReelAudioLine({ label, owner, onNavigate }: AudioProps) {
  const name = audioName(label, owner);
  const scrolls = name.length > 25;
  return (
    <Link href={audioHref(label, owner)} onClick={onNavigate} className="clip-sound" aria-label={`Open audio page: ${name}`}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></svg>
      <span className="clip-sound-clip"><span className={"clip-sound-track" + (scrolls ? " is-scrolling" : "")}><span>{name}</span>{scrolls && <span aria-hidden="true">{name}</span>}</span></span>
    </Link>
  );
}