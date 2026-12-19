"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { getTrending } from "@/lib/client";
import { useEvent, useInfinite } from "@/lib/hooks";
import type { PostDTO } from "@/lib/types";
import { PostGrid } from "@/components/Grid";
import { SuggestionStrip } from "@/components/Suggestions";
import { Empty, Spinner } from "@/components/ui";

export default function ExplorePage() {
  const { items, loading, sentinel, hasMore, reload } = useInfinite<PostDTO>("/explore");
  useEvent("gs:refresh", reload);
  const [tags, setTags] = useState<{ tag: string; n: number }[]>([]);
  useEffect(() => {
    let alive = true;
    getTrending()
      .then((d) => {
        if (alive) setTags(d.tags);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return (
    <div style={{ maxWidth: 960, margin: "0 auto" }}>
      <div className="head rise">
        <div>
          <h1>Explore</h1>
          <p className="sub">Discover people, fresh ideas, and trending posts.</p>
        </div>
      </div>
      {tags.length > 0 && (
        <div className="chips rise" style={{ marginBottom: 14, ["--i" as string]: 1 }}>
          {tags.map((t) => (
            <Link key={t.tag} href={`/tag/${t.tag}`}>
              #{t.tag} <span className="sub">{t.n}</span>
            </Link>
          ))}
        </div>
      )}
      <div className="rise" style={{ marginBottom: 16, ["--i" as string]: 2 }}>
        <h2 style={{ margin: "0 4px 8px" }}>Suggested accounts</h2>
        <SuggestionStrip />
      </div>
      {loading ? <Spinner /> : items.length === 0 ? <Empty icon="search" title="Nothing to explore yet" sub="Check back soon for new content." /> : <PostGrid items={items} mosaic />}
      {hasMore && <div ref={sentinel}><Spinner /></div>}
    </div>
  );
}
