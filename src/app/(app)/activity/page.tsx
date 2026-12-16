"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, timeAgo } from "@/lib/client";
import type { NotifDTO } from "@/lib/types";
import { useApp } from "@/components/app";
import { Avatar, Empty, FollowBtn, Spinner, VB } from "@/components/ui";

const TEXT: Record<string, string> = {
  like: "ne tumhari post like ki ❤️",
  comment: "ne comment kiya:",
  reply: "ne tumhare comment ka reply kiya:",
  mention: "ne tumhe mention kiya:",
  follow: "ne tumhe follow karna shuru kiya 🙌",
  follow_request: "ne tumhe follow request bheji hai",
  follow_accept: "ne tumhari follow request accept kar li ✅",
  story_like: "ne tumhari vibe like ki 💛",
  comment_like: "ne tumhare comment ko like kiya 👍",
};

function Row({ n, i, onDone }: { n: NotifDTO; i: number; onDone: (id: number) => void }) {
  const app = useApp();
  const [busy, setBusy] = useState(false);
  const respond = async (accept: boolean) => {
    setBusy(true);
    await api(`/requests/${n.actorId}`, { body: { accept } }).catch(() => {});
    app.toast(accept ? `@${n.username} ab tumhe follow karta hai ✅` : "Request hata di");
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
        <VB show={n.verified} /> {TEXT[n.type] ?? "ne kuch kiya"}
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
      {!n.read && <i className="dot" aria-label="Naya" />}
    </div>
  );
}

export default function ActivityPage() {
  const [items, setItems] = useState<NotifDTO[] | null>(null);
  useEffect(() => {
    api<{ items: NotifDTO[] }>("/notifications")
      .then((d) => {
        setItems(d.items);
        if (d.items.some((x) => !x.read))
          setTimeout(() => {
            api("/notifications/read", { body: {} })
              .then(() => window.dispatchEvent(new Event("gs:counts")))
              .catch(() => {});
          }, 1800);
      })
      .catch(() => setItems([]));
  }, []);
  const rm = (id: number) => setItems((l) => (l ?? []).filter((x) => x.id !== id));
  const fresh = (items ?? []).filter((x) => !x.read);
  const old = (items ?? []).filter((x) => x.read);
  return (
    <div style={{ maxWidth: 680, margin: "0 auto" }}>
      <div className="head rise">
        <div>
          <h1>Activity</h1>
          <p className="sub">Kisne kya kiya — sab yahan</p>
        </div>
      </div>
      {!items ? (
        <Spinner />
      ) : items.length === 0 ? (
        <div className="lite"><Empty em="🔔" title="Abhi shaanti hai" sub="Jab koi like, comment ya follow karega, yahan dikhega" /></div>
      ) : (
        <div className="lite card" style={{ padding: 10 }}>
          {fresh.length > 0 && <h2 style={{ padding: "8px 10px" }}>Naya ✨</h2>}
          {fresh.map((n, i) => <Row key={n.id} n={n} i={i} onDone={rm} />)}
          {old.length > 0 && <h2 style={{ padding: "12px 10px 8px" }}>Pehle ka</h2>}
          {old.map((n, i) => <Row key={n.id} n={n} i={i + fresh.length} onDone={rm} />)}
        </div>
      )}
    </div>
  );
}
