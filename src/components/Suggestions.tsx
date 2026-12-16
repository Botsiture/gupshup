"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import type { UserLite } from "@/lib/types";
import { Avatar, FollowBtn, VB } from "./ui";

export function useSuggestions(limit = 6) {
  const [items, setItems] = useState<UserLite[] | null>(null);
  useEffect(() => {
    api<{ items: UserLite[] }>(`/suggestions?limit=${limit}`)
      .then((d) => setItems(d.items))
      .catch(() => setItems([]));
  }, [limit]);
  return items;
}

export function SuggestionList({ limit = 5 }: { limit?: number }) {
  const items = useSuggestions(limit);
  if (!items) return <div className="spin" />;
  if (!items.length) return <p className="sub">Abhi koi suggestion nahi 🙌</p>;
  return (
    <>
      {items.map((u) => (
        <div key={u.id} className="li" style={{ padding: "7px 4px", cursor: "default" }}>
          <Link href={`/${u.username}`}>
            <Avatar u={u} size={38} />
          </Link>
          <Link href={`/${u.username}`} style={{ flex: 1, minWidth: 0 }}>
            <b style={{ fontSize: 13, display: "block", overflow: "hidden", textOverflow: "ellipsis" }}>
              {u.username}
              <VB show={u.verified} />
            </b>
            <small style={{ color: "var(--mu)", fontSize: 11.5 }}>{u.mutual ? `${u.mutual} mutual` : u.name}</small>
          </Link>
          <FollowBtn username={u.username} rel={u.rel ?? "none"} />
        </div>
      ))}
    </>
  );
}

export function SuggestionStrip() {
  const items = useSuggestions(10);
  if (!items?.length) return null;
  return (
    <div className="sugg">
      {items.map((u, i) => (
        <div key={u.id} className="sg2 lite rise" style={{ ["--i" as string]: i }}>
          <Link href={`/${u.username}`}>
            <Avatar u={u} size={64} />
          </Link>
          <Link href={`/${u.username}`}>
            <b>
              {u.username}
              <VB show={u.verified} />
            </b>
          </Link>
          <small className="sub">{u.name}</small>
          <div style={{ marginTop: 6 }}>
            <FollowBtn username={u.username} rel={u.rel ?? "none"} />
          </div>
        </div>
      ))}
    </div>
  );
}
