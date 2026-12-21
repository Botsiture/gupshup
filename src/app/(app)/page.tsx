"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { getTrending } from "@/lib/client";
import { useEvent, useInfinite } from "@/lib/hooks";
import type { PostDTO } from "@/lib/types";
import { useApp } from "@/components/app";
import { PostCard } from "@/components/PostCard";
import StoryTray from "@/components/StoryTray";
import { SuggestionList, SuggestionStrip, useSuggestions } from "@/components/Suggestions";
import { Avatar, Empty, FollowBtn, Icon, PostSkeleton, VB } from "@/components/ui";

/** Instagram's inline "Suggested for you" row at the top of the feed. */
function FeedSuggest() {
  const items = useSuggestions(4);
  const [gone, setGone] = useState(false);
  if (gone || !items?.length) return null;
  return (
    <div className="feed-suggest lite rise">
      <div className="feed-suggest-head">
        <b>Suggested for you</b>
        <button type="button" aria-label="Dismiss suggestions" onClick={() => setGone(true)}>
          <Icon n="close" size={15} />
        </button>
      </div>
      <div className="feed-suggest-list">
        {items.map((u) => (
          <div key={u.id} className="feed-suggest-item">
            <Link href={`/${u.username}`}>
              <Avatar u={u} size={44} />
            </Link>
            <Link href={`/${u.username}`} className="feed-suggest-meta">
              <b>
                {u.username}
                <VB show={u.verified} />
              </b>
              <small>{u.mutual ? `${u.mutual} mutual followers` : u.name}</small>
            </Link>
            <FollowBtn username={u.username} rel={u.rel ?? "none"} />
          </div>
        ))}
      </div>
    </div>
  );
}

function Rail() {
  const { me } = useApp();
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
    <aside className="rail">
      <Link href={`/${me.username}`} className="lite card row rise" style={{ gap: 12 }}>
        <Avatar u={me} size={48} />
        <p style={{ minWidth: 0 }}>
          <b style={{ display: "block" }}>{me.username}</b>
          <span className="sub">{me.name}</span>
        </p>
      </Link>
      <div className="lite card rise" style={{ ["--i" as string]: 1 }}>
        <h2 style={{ marginBottom: 6 }}>Suggested for you</h2>
        <SuggestionList limit={5} />
      </div>
      {tags.length > 0 && (
        <div className="lite card rise" style={{ ["--i" as string]: 2 }}>
          <h2 style={{ marginBottom: 10 }}>Trending now</h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }} className="chips">
            {tags.slice(0, 8).map((t) => (
              <Link key={t.tag} href={`/tag/${t.tag}`} style={{ padding: "6px 12px", borderRadius: 99, background: "rgba(255,255,255,.07)", fontSize: 12.5 }}>
                #{t.tag}
              </Link>
            ))}
          </div>
        </div>
      )}
      <p className="sub" style={{ padding: "0 6px" }}>Pixora · made for sharing · no algorithm drama</p>
    </aside>
  );
}

export default function FeedPage() {
  const app = useApp();
  const [favMode, setFavMode] = useState(false);
  useEffect(() => {
    const h = (e: Event) => setFavMode((e as CustomEvent<string>).detail === "favorites");
    window.addEventListener("gs:feed-mode", h);
    return () => window.removeEventListener("gs:feed-mode", h);
  }, []);
  const { items, setItems, loading, sentinel, reload, hasMore, error } = useInfinite<PostDTO>(favMode ? "/feed?favorites=1" : "/feed");
  const reels = items.filter((x) => x.kind === "reel");
  useEvent("gs:posted", reload);
  useEvent("gs:refresh", reload);

  return (
    <div className="feedwrap">
      <div>
        <StoryTray />
        <FeedSuggest />
        {loading && [0, 1].map((i) => <PostSkeleton key={i} />)}
        {error && <Empty icon="alert" title="Couldn't load your feed" sub={error} />}
        {!loading && !error && items.length === 0 && (
          <div className="lite rise" style={{ padding: 10 }}>
            <Empty
              icon="image"
              title={favMode ? "No favorites posts yet" : "Your feed is empty"}
              sub={favMode ? "Add accounts to Favorites from their profile's Following menu." : "Follow people or share your first post!"}
            />
            {!favMode && <SuggestionStrip />}
          </div>
        )}
        {items.map((p, i) => (
          <PostCard
            key={p.id}
            post={p}
            i={i}
            onOpenReel={p.kind === "reel" ? () => app.openReel(reels, reels.findIndex((x) => x.id === p.id)) : undefined}
            onRemoved={(id) => setItems((l) => l.filter((x) => x.id !== id))}
          />
        ))}
        {hasMore && (
          <div ref={sentinel}>
            <PostSkeleton />
          </div>
        )}
        {!loading && !hasMore && items.length > 0 && (
          <div className="empty" style={{ padding: 30 }}>
            <span className="em"><Icon n="sparkles" /></span>
            <b>You&apos;re all caught up!</b>
            <p>Take a break or discover more in Explore.</p>
            <Link href="/explore" className="btn lime" style={{ display: "inline-block", marginTop: 12 }}>Explore</Link>
          </div>
        )}
      </div>
      <Rail />
    </div>
  );
}
