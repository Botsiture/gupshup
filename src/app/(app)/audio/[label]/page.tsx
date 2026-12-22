"use client";
import { useParams } from "next/navigation";
import { useApp } from "@/components/app";
import { useInfinite } from "@/lib/hooks";
import type { PostDTO } from "@/lib/types";
import { PostGrid } from "@/components/Grid";
import { Empty, Spinner } from "@/components/ui";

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
  const displayTitle = original ? `Original audio · ${source?.username ?? ""}` : title;
  const sourceUrl = source?.metadata?.audioUrl || source?.media.find((media) => media.type === "video")?.url || "";
  const sourcePostId = original ? requestedSourceId || source?.id : undefined;
  const useAudio = () => {
    if (!sourceUrl) { app.toast("This audio is not available for recording yet."); return; }
    app.openCreate("clip", { label: original ? "" : title, url: sourceUrl, sourcePostId });
  };
  return (
    <div className="audio-page">
      <header className="audio-hero lite card rise">
        <span className="audio-hero-disc" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></svg></span>
        <div className="audio-hero-copy"><h1>{displayTitle}</h1><p className="sub">{meta ? `${meta.count ?? items.length} reels using this audio` : "Loading audio…"}</p></div>
      </header>
      <button className="btn lime audio-use-button" type="button" disabled={loading || !sourceUrl} onClick={useAudio}>Use audio</button>
      {loading ? <Spinner /> : error ? <Empty icon="play" title="Could not load this audio" sub="Please try again." /> : items.length === 0 ? <Empty icon="play" title="No reels with this audio yet" sub="Use this audio in your own clip to appear here." /> : <PostGrid items={items} mosaic />}
      {hasMore && <div ref={sentinel} className="audio-more"><Spinner /></div>}
    </div>
  );
}