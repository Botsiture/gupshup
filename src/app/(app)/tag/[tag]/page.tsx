"use client";
import { useParams } from "next/navigation";
import { useInfinite } from "@/lib/hooks";
import type { PostDTO } from "@/lib/types";
import { PostGrid } from "@/components/Grid";
import { Empty, Spinner } from "@/components/ui";

export default function TagPage() {
  const { tag } = useParams<{ tag: string }>();
  const t = decodeURIComponent(tag);
  const { items, meta, loading, sentinel, hasMore } = useInfinite<PostDTO>(`/tags/${encodeURIComponent(t)}`);
  return (
    <div style={{ maxWidth: 960, margin: "0 auto" }}>
      <div className="lite card rise" style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 14 }}>
        <span className="logo" style={{ width: 64, height: 64, borderRadius: 20, fontSize: 30 }}>#</span>
        <div>
          <h1>#{t}</h1>
          <p className="sub">{meta ? `${meta.count} posts` : "…"}</p>
        </div>
      </div>
      {loading ? <Spinner /> : items.length === 0 ? <Empty icon="tag" title="No posts for this tag yet" sub="Be the first to share a post with this tag!" /> : <PostGrid items={items} mosaic />}
      {hasMore && <div ref={sentinel}><Spinner /></div>}
    </div>
  );
}
