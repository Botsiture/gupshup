"use client";
import Link from "next/link";

type AudioProps = { label?: string; owner: string; postId: number; audioSourcePostId?: number; thumbnailUrl?: string | null; onNavigate?: () => void };

export function audioName(label: string | undefined, owner: string) {
  return label?.trim() ? label.trim() : `Original audio · ${owner}`;
}

export function audioHref(label: string | undefined, owner: string, postId: number, audioSourcePostId?: number) {
  const key = label?.trim() ? label.trim() : `original:${audioSourcePostId || postId}`;
  return `/audio/${encodeURIComponent(key)}`;
}

export function ReelAudioButton({ label, owner, postId, audioSourcePostId, thumbnailUrl, onNavigate }: AudioProps) {
  const name = audioName(label, owner);
  return (
    <Link href={audioHref(label, owner, postId, audioSourcePostId)} onClick={onNavigate} className="ra-btn" aria-label={`Open audio page: ${name}`}>
      <span className="ra-thumb" aria-hidden="true">
        {thumbnailUrl ? <img src={thumbnailUrl} alt="" /> : <svg viewBox="0 0 24 24"><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></svg>}
      </span>
    </Link>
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