"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import type { UserLite } from "@/lib/types";
import { useApp } from "./app";
import { Avatar, FollowBtn, Icon, Modal, Spinner, VB } from "./ui";

/* followers / following / likers / story viewers */
export function UsersModal({ title, url, onClose }: { title: string; url: string; onClose: () => void }) {
  const { me } = useApp();
  const [items, setItems] = useState<(UserLite & { liked?: boolean })[] | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    api<{ items: UserLite[] }>(url)
      .then((d) => setItems(d.items))
      .catch((e) => setErr(e.message));
  }, [url]);
  return (
    <Modal onClose={onClose} title={title} width={440}>
      <div className="mb" style={{ minHeight: 160, maxHeight: "60dvh" }}>
        {err ? (
          <p className="sub" style={{ textAlign: "center", padding: 30 }}>🔒 {err}</p>
        ) : !items ? (
          <Spinner />
        ) : items.length === 0 ? (
          <p className="sub" style={{ textAlign: "center", padding: 30 }}>Abhi yahan koi nahi 👀</p>
        ) : (
          items.map((u) => (
            <div key={u.id} className="li" style={{ cursor: "default" }}>
              <Link href={`/${u.username}`} onClick={onClose}>
                <Avatar u={u} size={42} />
              </Link>
              <Link href={`/${u.username}`} onClick={onClose} style={{ flex: 1, minWidth: 0 }}>
                <b style={{ fontSize: 13.5, display: "block" }}>{u.username}<VB show={u.verified} /></b>
                <small style={{ color: "var(--mu)", fontSize: 12 }}>{u.name}{u.liked ? " · ❤️" : ""}</small>
              </Link>
              {u.id !== me.id && <FollowBtn username={u.username} rel={u.rel ?? "none"} />}
            </div>
          ))
        )}
      </div>
    </Modal>
  );
}

/* send a post to friends via Gupshup (DM) */
export function ShareSheet({ postId, onClose }: { postId: number; onClose: () => void }) {
  const { toast } = useApp();
  const [items, setItems] = useState<UserLite[] | null>(null);
  const [sel, setSel] = useState<number[]>([]);
  const [note, setNote] = useState("");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<{ items: UserLite[] }>("/share/targets").then((d) => setItems(d.items)).catch(() => setItems([]));
  }, []);
  const list = (items ?? []).filter((u) => !q || (u.username + u.name).toLowerCase().includes(q.toLowerCase()));
  const send = async () => {
    setBusy(true);
    try {
      for (const id of sel) {
        const c = await api<{ id: number }>("/chats", { body: { userId: id } });
        await api(`/chats/${c.id}/messages`, { body: { kind: "post", postId } });
        if (note.trim()) await api(`/chats/${c.id}/messages`, { body: { kind: "text", body: note.trim() } });
      }
      toast(`${sel.length} ko bhej diya ✈️`);
      window.dispatchEvent(new Event("gs:counts"));
      onClose();
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${location.origin}/p/${postId}`);
      toast("Link copy ho gaya 🔗");
    } catch {
      toast("Copy nahi hua, link manually le lo: /p/" + postId);
    }
    onClose();
  };
  return (
    <Modal onClose={onClose} title="Share karo" width={440}>
      <div style={{ padding: "10px 16px 0" }}>
        <input className="inp" placeholder="Dost dhundo…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="mb" style={{ minHeight: 180, maxHeight: "44dvh" }}>
        {!items ? (
          <Spinner />
        ) : list.length === 0 ? (
          <p className="sub" style={{ textAlign: "center", padding: 24 }}>Koi nahi mila. Pehle kisi ko follow karo!</p>
        ) : (
          list.map((u) => {
            const on = sel.includes(u.id);
            return (
              <div key={u.id} className={"li" + (on ? " on" : "")} onClick={() => setSel(on ? sel.filter((x) => x !== u.id) : [...sel, u.id])}>
                <Avatar u={u} size={40} />
                <p><b>{u.username}</b><small>{u.name}</small></p>
                <span style={{ width: 22, height: 22, borderRadius: "50%", border: "2px solid " + (on ? "var(--lime)" : "rgba(255,255,255,.3)"), background: on ? "var(--lime)" : "none", color: "#111", display: "grid", placeItems: "center", transition: "all .25s var(--ease)" }}>
                  {on && <Icon n="check" size={13} style={{ strokeWidth: 3 }} />}
                </span>
              </div>
            );
          })
        )}
      </div>
      <div style={{ padding: 12, borderTop: "1px solid var(--ln)", display: "grid", gap: 10 }}>
        {sel.length > 0 && <input className="inp" placeholder="Kuch likh do (optional)…" value={note} onChange={(e) => setNote(e.target.value)} />}
        <div className="row">
          <button className="btn" onClick={copy}><Icon n="link" size={14} style={{ verticalAlign: -2, marginRight: 6 }} />Link copy</button>
          <button className="btn lime" style={{ flex: 1 }} disabled={!sel.length || busy} onClick={send}>
            {busy ? "Bhej raha…" : sel.length ? `Bhejo (${sel.length})` : "Kisi ko chuno"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
