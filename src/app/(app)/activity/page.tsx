"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, timeAgo } from "@/lib/client";
import type { NotifDTO } from "@/lib/types";
import { useApp } from "@/components/app";
import { Avatar, Empty, FollowBtn, Spinner, VB } from "@/components/ui";

const TEXT: Record<string, string> = {
  like: "liked your post",
  comment: "commented:",
  reply: "replied to your comment:",
  mention: "mentioned you:",
  follow: "started following you",
  follow_request: "sent you a follow request",
  follow_accept: "accepted your follow request",
  story_like: "liked your story",
  comment_like: "liked your comment",
};

function Row({ n, i, onDone }: { n: NotifDTO; i: number; onDone: (id: number) => void }) {
  const app = useApp();
  const [busy, setBusy] = useState(false);
  const respond = async (accept: boolean) => {
    setBusy(true);
    await api(`/requests/${n.actorId}`, { body: { accept } }).catch(() => {});
    app.toast(accept ? `@${n.username} is now following you` : "Request removed");
    onDone(n.id);
  };
  return (
    <div className={"nt rise" + (n.read ? "" : " un")} style={{ ["--i" as string]: Math.min(i, 8) }}>
      <Link href={`/${n.username}`}>
        <Avatar u={n} size={44} />
      </Link>
      <p
        style={{ cursor: n.postId ? "pointer" : "default" }}
        onClick={() => n.postId && app.openPost(n.postId)}
      >
        <Link href={`/${n.username}`} onClick={(e) => e.stopPropagation()}>
          <b>{n.username}</b>
        </Link>
        <VB show={n.verified} /> {TEXT[n.type] ?? "did something"}
        {n.text && <span className="sub"> “{n.text.length > 70 ? n.text.slice(0, 70) + "…" : n.text}”</span>}{" "}
        <span className="sub">{timeAgo(n.createdAt)}</span>
      </p>
      {n.type === "follow_request" && n.pending ? (
        <div className="row">
          <button className="btn lime sm" disabled={busy} onClick={() => respond(true)}>Confirm</button>
          <button className="btn sm" disabled={busy} onClick={() => respond(false)}>Delete</button>
        </div>
      ) : n.type === "follow" || n.type === "follow_accept" ? (
        <FollowBtn username={n.username} rel={n.rel} />
      ) : n.thumb ? (
        // eslint-disable-next-line @next/next/no-img-element
        n.thumbType === "video" ? <video className="th" src={n.thumb + "#t=0.5"} muted preload="metadata" onClick={() => n.postId && app.openPost(n.postId)} /> : <img className="th" src={n.thumb} alt="" loading="lazy" onClick={() => n.postId && app.openPost(n.postId)} style={{ cursor: "pointer" }} />
      ) : null}
      {!n.read && <i className="dot" aria-label="New" />}
    </div>
  );
}

export default function ActivityPage() {
  const [items, setItems] = useState<NotifDTO[] | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const onRefresh = () => setTick((t) => t + 1);
    window.addEventListener("gs:refresh", onRefresh);
    return () => window.removeEventListener("gs:refresh", onRefresh);
  }, []);
  useEffect(() => {
    let alive = true;
    let readTimer = 0;
    api<{ items: NotifDTO[] }>("/notifications")
      .then((d) => {
        if (!alive) return;
        setItems(d.items);
        if (d.items.some((x) => !x.read))
          readTimer = window.setTimeout(() => {
            api("/notifications/read", { body: {} })
              .then(() => window.dispatchEvent(new Event("gs:counts")))
              .catch(() => {});
          }, 1800);
      })
      .catch(() => {
        if (alive) setItems([]);
      });
    return () => {
      alive = false;
      window.clearTimeout(readTimer);
    };
  }, [tick]);
  const rm = (id: number) => setItems((l) => (l ?? []).filter((x) => x.id !== id));
  const fresh = (items ?? []).filter((x) => !x.read);
  const old = (items ?? []).filter((x) => x.read);
  return (
    <div style={{ maxWidth: 680, margin: "0 auto" }}>
      <div className="head rise">
        <div>
          <h1>Activity</h1>
          <p className="sub">See what&apos;s happening in your community</p>
        </div>
      </div>
      {!items ? (
        <Spinner />
      ) : items.length === 0 ? (
        <div className="lite"><Empty icon="bell" title="Nothing new yet" sub="Likes, comments and follows will appear here." /></div>
      ) : (
        <div className="lite card" style={{ padding: 10 }}>
          {fresh.length > 0 && <h2 style={{ padding: "8px 10px" }}>New</h2>}
          {fresh.map((n, i) => <Row key={n.id} n={n} i={i} onDone={rm} />)}
          {old.length > 0 && <h2 style={{ padding: "12px 10px 8px" }}>Earlier</h2>}
          {old.map((n, i) => <Row key={n.id} n={n} i={i + fresh.length} onDone={rm} />)}
        </div>
      )}
    </div>
  );
}
