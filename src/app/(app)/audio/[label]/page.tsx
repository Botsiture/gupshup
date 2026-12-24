"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useApp } from "@/components/app";
import { api } from "@/lib/client";
import { useInfinite } from "@/lib/hooks";
import type { PostDTO } from "@/lib/types";
import { PostGrid } from "@/components/Grid";
import { Avatar, Empty, Icon, Spinner } from "@/components/ui";

function readKey(raw: string) { try { return decodeURIComponent(raw); } catch { return raw; } }

export default function AudioPage() {
  const app = useApp();
  const params = useParams<{ label: string }>();
  const audioKey = readKey(params.label);
  const original = audioKey.startsWith("original:");
  const title = original ? "Original audio" : audioKey;
  const { items, meta, loading, sentinel, hasMore, error } = useInfinite<PostDTO>(`/audio/${encodeURIComponent(audioKey)}`);
  const requestedSourceId = original ? Number(audioKey.slice("original:".length)) : 0;
  const source = (requestedSourceId ? items.find((post) => post.id === requestedSourceId) : undefined)
    ?? items.find((post) => post.metadata?.audioUrl || post.media.some((media) => media.type === "video"));
  const sourceUser = meta?.sourceUser ?? (source ? { username: source.username, name: source.name, avatarUrl: source.avatarUrl } : null);
  const displayTitle = original ? `Original audio · ${sourceUser?.username ?? ""}` : title;
  const sourceUrl = source?.metadata?.audioUrl || source?.media.find((media) => media.type === "video")?.url || "";
  const sourcePostId = original ? requestedSourceId || source?.id : undefined;
  const [savedOverride, setSavedOverride] = useState<boolean | null>(null);
  const saved = savedOverride ?? !!meta?.saved;

  const useAudio = () => {
    if (!sourceUrl) { app.toast("This audio is not available for recording yet."); return; }
    app.openCreate("clip", { label: original ? "" : title, url: sourceUrl, sourcePostId });
  };

  const toggleSave = async () => {
    const next = !saved;
    setSavedOverride(next);
    try {
      const result = await api<{ saved: boolean }>(`/audio/${encodeURIComponent(audioKey)}/save`, { body: { on: next } });
      setSavedOverride(result.saved);
      app.toast(result.saved ? "Audio saved" : "Audio removed from Saved");
      window.dispatchEvent(new Event("gs:summary"));
    } catch (e) {
      setSavedOverride(!next);
      app.toast((e as Error).message);
    }
  };

  const share = () => app.shareAudio({
    key: audioKey,
    title: displayTitle,
    thumbnailUrl: sourceUser?.avatarUrl ?? null,
  });

  return (
    <div className="audio-page">
      <header className="audio-hero lite card rise">
        <span className="audio-hero-avatar">
          {sourceUser
            ? <Avatar u={sourceUser} size={62} />
            : <span className="audio-hero-disc" aria-hidden="true"><Icon n="music" size={28} /></span>}
        </span>
        <div className="audio-hero-copy">
          <h1>{displayTitle}</h1>
          <p className="sub">{meta ? `${meta.count ?? items.length} clips using this audio` : "Loading audio…"}</p>
        </div>
        <div className="audio-hero-actions">
          <button type="button" className={"audio-action" + (saved ? " saved" : "")} aria-label={saved ? "Remove saved audio" : "Save audio"} aria-pressed={saved} onClick={() => void toggleSave()}>
            <Icon n="bookmark" />
          </button>
          <button type="button" className="audio-action" aria-label="Share audio" onClick={share}>
            <Icon n="send" />
          </button>
        </div>
      </header>
      <button className="btn lime audio-use-button" type="button" disabled={loading || !sourceUrl} onClick={useAudio}>Use audio</button>
      {loading ? <Spinner /> : error ? <Empty icon="play" title="Could not load this audio" sub="Please try again." /> : items.length === 0 ? <Empty icon="play" title="No Clips with this audio yet" sub="Use this audio in your own clip to appear here." /> : <PostGrid items={items} mosaic />}
      {hasMore && <div ref={sentinel} className="audio-more"><Spinner /></div>}
    </div>
  );
}
