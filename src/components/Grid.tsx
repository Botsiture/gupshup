"use client";
import { memo } from "react";
import { compact, FILTERS } from "@/lib/client";
import type { PostDTO } from "@/lib/types";
import { useApp } from "./app";
import { Icon } from "./ui";

export const GridTile = memo(function GridTile({ post, cls = "", i = 0, showViews = false }: { post: PostDTO; cls?: string; i?: number; showViews?: boolean }) {
  const { openPost } = useApp();
  const m = post.media[0];
  const css = FILTERS[post.filter]?.css;
  const st = css && css !== "none" ? { filter: css } : undefined;
  return (
    <button className={"gt rise " + (post.isPinned ? "pinned " : "") + cls} style={{ ["--i" as string]: i % 6 }} onClick={() => openPost(post.id, "post")} aria-label={`${post.username}'s post`}>
      {post.isPinned && (
        <span className="pinb" aria-label="Pinned to profile">
          <Icon n="pin" fill size={14} />
        </span>
      )}
      {m?.type === "video" ? (
        <video src={m.url + "#t=0.5"} muted playsInline preload="metadata" style={st} />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        m && <img src={m.url} alt="" loading="lazy" decoding="async" style={st} />
      )}
      {(post.media.length > 1 || m?.type === "video") && (
        <span className="ty">
          <Icon n={post.media.length > 1 ? "layers" : "play"} fill />
        </span>
      )}
      <span className="hv">
        <span><Icon n="heart" fill /> {compact(post.likeCount)}</span>
        <span><Icon n="comment" fill /> {compact(post.commentCount)}</span>
      </span>
      {showViews && post.kind === "reel" && (
        <span className="view-count" aria-label={String(post.viewCount ?? 0) + " views"}>
          <Icon n="eye" size={13} /> {compact(post.viewCount ?? 0)}
        </span>
      )}
    </button>
  );
});

export function PostGrid({ items, mosaic, showViews = false }: { items: PostDTO[]; mosaic?: boolean; showViews?: boolean }) {
  return (
    <div className={mosaic ? "xp" : "grid3"}>
      {items.map((p, i) => (
        <GridTile key={p.id} post={p} i={i} showViews={showViews} cls={mosaic ? (i % 9 === 0 ? "big" : i % 9 === 5 ? "tall" : "") : ""} />
      ))}
    </div>
  );
}
