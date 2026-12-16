"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { useEvent, useInfinite } from "@/lib/hooks";
import type { PostDTO } from "@/lib/types";
import { useApp } from "@/components/app";
import { PostCard } from "@/components/PostCard";
import StoryTray from "@/components/StoryTray";
import { SuggestionList, SuggestionStrip } from "@/components/Suggestions";
import { Avatar, Empty, Icon, PostSkeleton } from "@/components/ui";

function Rail() {
  const { me } = useApp();
  const [tags, setTags] = useState<{ tag: string; n: number }[]>([]);
  useEffect(() => {
    api<{ tags: { tag: string; n: number }[] }>("/trending").then((d) => setTags(d.tags)).catch(() => {});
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
        <h2 style={{ marginBottom: 6 }}>Tere liye suggestions</h2>
        <SuggestionList limit={5} />
      </div>
      {tags.length > 0 && (
        <div className="lite card rise" style={{ ["--i" as string]: 2 }}>
          <h2 style={{ marginBottom: 10 }}>Abhi trending 🔥</h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }} className="chips">
            {tags.slice(0, 8).map((t) => (
              <Link key={t.tag} href={`/tag/${t.tag}`} style={{ padding: "6px 12px", borderRadius: 99, background: "rgba(255,255,255,.07)", fontSize: 12.5 }}>
                #{t.tag}
              </Link>
            ))}
          </div>
        </div>
      )}
      <p className="sub" style={{ padding: "0 6px" }}>Gupshup · made with chai ☕ · koi algorithm drama nahi</p>
    </aside>
  );
}

export default function FeedPage() {
  const app = useApp();
  const { items, setItems, loading, sentinel, reload, hasMore, error } = useInfinite<PostDTO>("/feed");
  useEvent("gs:posted", reload);

  return (
    <div className="feedwrap">
      <div>
        <StoryTray />
        <div className="lite card row rise" style={{ gap: 12, marginBottom: 14, ["--i" as string]: 1 }}>
          <Avatar u={app.me} size={42} />
          <button className="inp" style={{ textAlign: "left", color: "var(--mu)", cursor: "pointer" }} onClick={() => app.openCreate("post")}>
            Kya chal raha hai, {app.me.name.split(" ")[0]}? 👀
          </button>
          <button className="ib" aria-label="Photo ya video" onClick={() => app.openCreate("post")}>
            <Icon n="image" />
          </button>
          <button className="ib hide-m" aria-label="Clip" onClick={() => app.openCreate("clip")}>
            <Icon n="clips" />
          </button>
        </div>

        {loading && [0, 1].map((i) => <PostSkeleton key={i} />)}
        {error && <Empty em="😵" title="Feed load nahi hua" sub={error} />}
        {!loading && !error && items.length === 0 && (
          <div className="lite rise" style={{ padding: 10 }}>
            <Empty em="🌱" title="Feed abhi khaali hai" sub="Kuch log follow karo ya pehla post daal do!" />
            <SuggestionStrip />
          </div>
        )}
        {items.map((p, i) => (
          <PostCard key={p.id} post={p} i={i} onRemoved={(id) => setItems((l) => l.filter((x) => x.id !== id))} />
        ))}
        {hasMore && (
          <div ref={sentinel}>
            <PostSkeleton />
          </div>
        )}
        {!loading && !hasMore && items.length > 0 && (
          <div className="empty" style={{ padding: 30 }}>
            <span className="em">🎉</span>
            <b>Sab dekh liya!</b>
            <p>Ab thodi chai pi lo ☕ ya Explore me ghoom aao.</p>
            <Link href="/explore" className="btn lime" style={{ display: "inline-block", marginTop: 12 }}>Explore karo</Link>
          </div>
        )}
      </div>
      <Rail />
    </div>
  );
}
