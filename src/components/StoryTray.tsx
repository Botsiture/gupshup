"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { useEvent } from "@/lib/hooks";
import type { StoryGroup } from "@/lib/types";
import { useApp } from "./app";
import { Avatar } from "./ui";

export default function StoryTray() {
  const app = useApp();
  const [groups, setGroups] = useState<StoryGroup[] | null>(null);
  const load = useCallback(() => {
    api<{ groups: StoryGroup[] }>("/stories")
      .then((d) => setGroups(d.groups))
      .catch(() => setGroups([]));
  }, []);
  useEffect(load, [load]);
  useEvent("gs:stories", load);
  useEvent("gs:profile", load);
  useEvent("gs:refresh", load);

  if (!groups)
    return (
      <div className="tray lite" style={{ padding: 14, borderRadius: 20, marginBottom: 14 }}>
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="sti">
            <div className="skel" style={{ width: 62, height: 62, borderRadius: "50%" }} />
            <div className="skel" style={{ width: 44, height: 8 }} />
          </div>
        ))}
      </div>
    );

  const visibleGroups = groups.filter((g) => g.stories.length > 0);
  return (
    <div className="tray lite rise" style={{ padding: 14, borderRadius: 20, marginBottom: 14 }} aria-label="Stories">
      {groups.map((g, i) => {
        const has = g.stories.length > 0;
        return (
          <button
            key={g.user.id}
            className="sti"
            onClick={() => {
              if (g.isMe && !has) {
                app.openCreate("vibe");
                return;
              }
              const index = visibleGroups.findIndex((x) => x.user.id === g.user.id);
              if (index >= 0) app.openStories(visibleGroups, index);
            }}
            aria-label={g.isMe ? "Your story" : `${g.user.username}'s story`}
          >
            <span style={{ position: "relative", display: "inline-grid" }}>
              <Avatar u={g.isMe ? { ...g.user, avatarUrl: app.me.avatarUrl, name: app.me.name, username: app.me.username } : g.user} size={66} ring={has ? (g.allSeen ? "seen" : g.closeFriend ? "cf" : "new") : undefined} />
              {g.isMe && (
                <span
                  className="addb"
                  role="button"
                  aria-label="Add to story"
                  onClick={(e) => {
                    e.stopPropagation();
                    app.openCreate("vibe");
                  }}
                >
                  +
                </span>
              )}
            </span>
            <span style={{ color: g.allSeen && !g.isMe ? "var(--mu)" : "var(--tx)" }}>{g.isMe ? "Your story" : g.user.username}</span>
            {i < 0 && null}
          </button>
        );
      })}
    </div>
  );
}
