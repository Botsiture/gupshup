"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { api, compressImage, timeAgo, uploadFile } from "@/lib/client";
import type { ChatDTO, MessageDTO, UserLite } from "@/lib/types";
import { useApp } from "@/components/app";
import { Avatar, Empty, Icon, Modal, Spinner, VB } from "@/components/ui";
import CallPanel from "@/components/CallPanel";

const isBig = (t: string) => t.length <= 8 && t.length > 0 && !/[A-Za-z0-9\u0900-\u097F]/.test(t);

function preview(c: ChatDTO, me: number) {
  const mine = c.lastSender === me;
  const b = c.kind === "image" ? "Photo" : c.kind === "video" ? "Video" : c.kind === "post" ? "Shared a post" : c.kind === "story" ? "Replied to story" : c.body || "New chat";
  return (mine ? "You: " : "") + b;
}

const threadCache = new Map<number, { messages: MessageDTO[]; other: UserLite & { hasStory?: boolean } }>();
let chatListCache: ChatDTO[] | null = null;

type NoteDTO = {
  id: number;
  userId: number;
  username: string;
  name: string;
  avatarUrl: string | null;
  verified: boolean;
  text: string;
  createdAt: string;
  expiresAt: string;
  isMe: boolean;
};

function NotesTray() {
  const { me, toast } = useApp();
  const [notes, setNotes] = useState<NoteDTO[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [viewing, setViewing] = useState<NoteDTO | null>(null);
  const mine = notes?.find((note) => note.isMe) ?? null;
  const others = (notes ?? []).filter((note) => !note.isMe);

  const load = useCallback(async () => {
    try {
      const data = await api<{ items: NoteDTO[] }>("/notes");
      setNotes(data.items);
    } catch {
      setNotes((current) => current ?? []);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    const timer = window.setInterval(() => {
      if (!document.hidden) void load();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const save = async () => {
    const text = draft.trim();
    if (!text) {
      toast("Write a note first.");
      return;
    }
    try {
      await api("/notes", { body: { text } });
      await load();
      setEditing(false);
      toast("Note shared for 24 hours.");
    } catch (error) {
      toast((error as Error).message);
    }
  };

  const remove = async () => {
    try {
      await api("/notes", { method: "DELETE" });
      await load();
      setEditing(false);
      toast("Note deleted.");
    } catch (error) {
      toast((error as Error).message);
    }
  };

  return (
    <>
      <section className="notes-tray" aria-label="Notes">
        <div className="notes-heading">Notes</div>
        <div className="notes-track">
          <button type="button" className="note-item" onClick={() => { setDraft(mine?.text ?? ""); setEditing(true); }} aria-label="Create or edit your note">
            <span className="note-bubble">{mine?.text ?? "Add a note…"}</span>
            <Avatar u={me} size={52} />
            <small>Your note</small>
          </button>
          {others.map((note) => (
            <button type="button" className="note-item" key={note.id} onClick={() => setViewing(note)}>
              <span className="note-bubble">{note.text}</span>
              <Avatar u={note} size={52} />
              <small>@{note.username}</small>
            </button>
          ))}
        </div>
      </section>
      {editing && (
        <Modal onClose={() => setEditing(false)} title="Share a note" width={420}>
          <div style={{ padding: "8px 16px 16px", display: "grid", gap: 10 }}>
            <textarea className="inp" rows={3} maxLength={60} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Share a thought…" />
            <small className="sub">{draft.length}/60 · Visible to people you follow for 24 hours</small>
            <button className="btn lime" onClick={save}>Share note</button>
            {mine && <button className="btn" onClick={remove}>Delete current note</button>}
          </div>
        </Modal>
      )}
      {viewing && (
        <Modal onClose={() => setViewing(null)} title={"@" + viewing.username} width={360}>
          <div style={{ padding: 20, display: "grid", justifyItems: "center", gap: 12, textAlign: "center" }}>
            <Avatar u={viewing} size={64} />
            <b>{viewing.name}</b>
            <p>{viewing.text}</p>
            <small className="sub">Notes disappear after 24 hours.</small>
          </div>
        </Modal>
      )}
    </>
  );
}

function NewChat({ onPick, onClose }: { onPick: (id: number) => void; onClose: () => void }) {
  const [items, setItems] = useState<UserLite[] | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      (q.trim() ? api<{ users: UserLite[] }>("/search?q=" + encodeURIComponent(q.trim())).then((d) => d.users) : api<{ items: UserLite[] }>("/share/targets").then((d) => d.items))
        .then((list) => {
          if (alive) setItems(list);
        })
        .catch(() => {
          if (alive) setItems([]);
        });
    }, 180);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q]);
  const pick = async (u: UserLite) => {
    const c = await api<{ id: number }>("/chats", { body: { userId: u.id } }).catch(() => null);
    if (c) {
      onPick(c.id);
      onClose();
    }
  };
  return (
    <Modal onClose={onClose} title="New message" width={440}>
      <div style={{ padding: "10px 16px 0" }}>
        <input className="inp" autoFocus placeholder="Who would you like to message?" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="mb" style={{ minHeight: 200, maxHeight: "50dvh" }}>
        {!items ? <Spinner /> : items.length === 0 ? <p className="sub" style={{ textAlign: "center", padding: 24 }}>No people found</p> : items.map((u) => (
          <div key={u.id} className="li" onClick={() => pick(u)}>
            <Avatar u={u} size={40} />
            <p><b>{u.username}<VB show={u.verified} /></b><small>{u.name}</small></p>
          </div>
        ))}
      </div>
    </Modal>
  );
}

function Bubble({ m, mine, tight, onReact, onDelete }: { m: MessageDTO; mine: boolean; tight: boolean; onReact: (e: string | null) => void; onDelete: () => void }) {
  const liked = !!(m.reactions && m.reactions.length);
  const media = m.kind === "image" || m.kind === "video" || m.kind === "post";
  return (
    <div className={"mrow" + (mine ? " me" : "")} style={{ marginBottom: liked ? 14 : 0, marginTop: tight ? 0 : 6 }}>
      <div
        className={"mb2" + (media ? " media" : "") + (m.kind === "text" && isBig(m.body) ? " big" : "") + (tight ? " tight" : "")}
        onDoubleClick={() => onReact(liked ? null : "heart")}
      >
        {m.kind === "image" && m.mediaUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={m.mediaUrl} alt="Sent photo" loading="lazy" decoding="async" />
        )}
        {m.kind === "video" && m.mediaUrl && <video src={m.mediaUrl} controls playsInline preload="metadata" />}
        {m.kind === "post" &&
          (m.post ? (
            <Link href={`/p/${m.post.id}`} className="shp">
              {m.post.url && (m.post.type === "video" ? <video src={m.post.url + "#t=0.5"} muted preload="metadata" /> : /* eslint-disable-next-line @next/next/no-img-element */ <img src={m.post.url} alt="" loading="lazy" decoding="async" />)}
              <div><b>@{m.post.username}</b> {m.post.caption}</div>
            </Link>
          ) : (
            <i style={{ opacity: 0.7 }}>This post is no longer available</i>
          ))}
        {m.kind === "story" && (
          <div>
            <small style={{ opacity: 0.7, display: "block", marginBottom: 4 }}><Icon n="reply" size={12} /> Replied to story</small>
            {m.mediaUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={m.mediaUrl} alt="" decoding="async" style={{ width: 64, height: 100, objectFit: "cover", borderRadius: 10, display: "block", marginBottom: 6 }} />
            )}
            {m.body}
          </div>
        )}
        {m.kind === "text" && <span className="mb2-text">{String(m.body ?? "")}</span>}
        {liked && <span className="rx"><Icon n="heart" fill size={11} /></span>}
      </div>
      <div className="mact">
        <button aria-label="Like message" onClick={() => onReact(liked ? null : "heart")}>
          <Icon n="heart" size={13} />
        </button>
        {mine && (
          <button aria-label="Unsend message" onClick={onDelete}>
            <Icon n="trash" size={13} />
          </button>
        )}
      </div>
    </div>
  );
}

function Thread({ chatId, onBack, onChanged }: { chatId: number; onBack: () => void; onChanged: () => void }) {
  const { me, toast } = useApp();
  const cachedThread = threadCache.get(chatId);
  const [msgs, setMsgs] = useState<MessageDTO[] | null>(() => cachedThread?.messages ?? null);
  const [other, setOther] = useState<(UserLite & { hasStory?: boolean }) | null>(() => cachedThread?.other ?? null);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [loadError, setLoadError] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const file = useRef<HTMLInputElement>(null);
  const initialized = useRef(!!cachedThread);
  const latestMessageId = useRef(cachedThread?.messages.reduce((max, message) => Math.max(max, message.id), 0) ?? 0);
  const polling = useRef(false);

  const load = useCallback(async (forceFull = false): Promise<number> => {
    if (polling.current) return 0;
    polling.current = true;
    try {
      const incremental = initialized.current && !forceFull;
      const after = latestMessageId.current;
      const endpoint = `/chats/${chatId}/messages${incremental ? `?after=${after}` : ""}`;
      const d = await api<{
        messages: MessageDTO[];
        other?: UserLite & { hasStory?: boolean };
        readReceipts?: { id: number; readAt: string }[];
        typing: boolean;
      }>(endpoint);

      if (!incremental) {
        initialized.current = true;
        const serverMaxId = d.messages.reduce((max, message) => Math.max(max, message.id), 0);
        latestMessageId.current = Math.max(latestMessageId.current, serverMaxId);
        setMsgs((current) => {
          // A full history request can finish after a new send has already been
          // confirmed. Keep those newer local rows instead of replacing them
          // with the older snapshot returned by the in-flight request.
          const merged = [...d.messages];
          for (const local of current ?? []) {
            if (
              (local.id < 0 || local.id > serverMaxId) &&
              !merged.some((message) => message.id === local.id)
            ) {
              merged.push(local);
            }
          }
          merged.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() || a.id - b.id);
          return merged;
        });
        if (d.other) setOther(d.other);
      } else if (d.messages.length) {
        latestMessageId.current = d.messages.reduce((max, message) => Math.max(max, message.id), after);
        setMsgs((current) => {
          const merged = [...(current ?? [])];
          for (const incoming of d.messages) {
            // Replace a matching optimistic row rather than showing the sent message twice.
            const pendingIndex = merged.findIndex((message) =>
              message.id < 0 &&
              message.senderId === incoming.senderId &&
              message.kind === incoming.kind &&
              message.body === incoming.body &&
              message.postId === incoming.postId,
            );
            if (pendingIndex >= 0) merged.splice(pendingIndex, 1);
            if (!merged.some((message) => message.id === incoming.id)) merged.push(incoming);
          }
          merged.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() || a.id - b.id);
          return merged;
        });
      }

      if (incremental && d.readReceipts?.length) {
        const receipts = new Map(d.readReceipts.map((receipt) => [receipt.id, receipt.readAt]));
        setMsgs((current) => (current ?? []).map((message) =>
          receipts.has(message.id) ? { ...message, readAt: receipts.get(message.id)! } : message,
        ));
      }

      setTyping(d.typing);
      setLoadError("");
      return d.messages.length;
    } catch (e) {
      if (forceFull) {
        toast((e as Error).message);
        setLoadError((e as Error).message || "Couldn't load messages.");
      }
      return 0;
    } finally {
      polling.current = false;
    }
  }, [chatId, toast]);

  useEffect(() => {
    const cached = threadCache.get(chatId);
    initialized.current = !!cached;
    latestMessageId.current = cached?.messages.reduce((max, message) => Math.max(max, message.id), 0) ?? 0;
    if (!cached) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMsgs(null);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setOther(null);
    }
    stick.current = true;
    load(true).then(onChanged);

    const poll = () => {
      if (document.hidden) return;
      load().then((received) => {
        if (received > 0) {
          onChanged();
          window.dispatchEvent(new Event("gs:counts"));
        }
      });
    };
    const iv = setInterval(poll, 4500);
    const onVisible = () => { if (!document.hidden) poll(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(iv);
      document.removeEventListener("visibilitychange", onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatId]);

  useEffect(() => {
    if (msgs && other) threadCache.set(chatId, { messages: msgs, other });
  }, [chatId, msgs, other]);

  useEffect(() => {
    const el = box.current;
    if (el && stick.current) el.scrollTo({ top: el.scrollHeight, behavior: "auto" });
  }, [msgs?.length, msgs ? msgs[msgs.length - 1]?.id : null, msgs ? msgs[msgs.length - 1]?.createdAt : null, typing]);

  const post = async (b: Record<string, unknown>, optimisticId?: number): Promise<boolean> => {
    setSending(true);
    stick.current = true;
    try {
      const result = await api<{ message: Partial<MessageDTO> & { id: number; senderId: number; kind: string; createdAt: string | Date } }>(`/chats/${chatId}/messages`, { body: b });
      const raw = result.message;
      if (!raw?.id) throw new Error("The server did not confirm the sent message.");
      const saved: MessageDTO = {
        id: Number(raw.id),
        senderId: Number(raw.senderId),
        kind: raw.kind as MessageDTO["kind"],
        body: String(raw.body ?? b.body ?? ""),
        mediaUrl: raw.mediaUrl ?? (typeof b.mediaUrl === "string" ? b.mediaUrl : null),
        postId: raw.postId ?? (typeof b.postId === "number" ? b.postId : null),
        readAt: raw.readAt ? new Date(raw.readAt).toISOString() : null,
        createdAt: raw.createdAt ? new Date(String(raw.createdAt)).toISOString() : new Date().toISOString(),
        reactions: raw.reactions ?? null,
        post: raw.post ?? null,
      };
      latestMessageId.current = Math.max(latestMessageId.current, saved.id);
      setMsgs((current) => {
        const merged = (current ?? []).filter((message) => message.id !== saved.id && message.id !== optimisticId);
        merged.push(saved);
        merged.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id);
        return merged;
      });
      onChanged();
      void load();
      return true;
    } catch (e) {
      toast((e as Error).message);
      return false;
    } finally {
      setSending(false);
    }
  };
  const sendText = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText("");
    const optimisticId = -(Date.now() * 100 + Math.floor(Math.random() * 100));
    const optimistic: MessageDTO = { id: optimisticId, senderId: me.id, kind: "text", body: t, mediaUrl: null, postId: null, readAt: null, createdAt: new Date().toISOString(), reactions: null, post: null };
    setMsgs((current) => {
      const next = [...(current ?? []).filter((message) => message.id !== optimisticId), optimistic];
      next.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() || a.id - b.id);
      return next;
    });
    const sent = await post({ kind: "text", body: t }, optimisticId);
    if (!sent) {
      setMsgs((l) => (l ?? []).filter((m) => m.id !== optimisticId));
      setText(t);
    }
  };
  const sendFile = async (f: File) => {
    try {
      setSending(true);
      const up = await uploadFile(f.type.startsWith("image/") ? await compressImage(f, 1280) : f);
      await post({ kind: up.type, mediaUrl: up.url });
    } catch (e) {
      toast((e as Error).message);
      setSending(false);
    }
  };
  const react = async (m: MessageDTO, emoji: string | null) => {
    const current = m.reactions ?? [];
    const next = emoji ? [{ emoji, userId: me.id }] : [];
    setMsgs((items) => (items ?? []).map((item) =>
      item.id === m.id
        ? { ...item, reactions: [...current.filter((reaction) => reaction.userId !== me.id), ...next] }
        : item,
    ));
    try {
      await api(`/messages/${m.id}/react`, { body: { emoji } });
    } catch (e) {
      setMsgs((items) => (items ?? []).map((item) => item.id === m.id ? { ...item, reactions: current } : item));
      toast((e as Error).message);
    }
  };
  const del = async (m: MessageDTO) => {
    setMsgs((l) => (l ?? []).filter((x) => x.id !== m.id));
    await api(`/messages/${m.id}`, { method: "DELETE" }).catch(() => {});
    onChanged();
  };

  const lastMine = [...(msgs ?? [])].reverse().find((m) => m.senderId === me.id && m.id > 0);

  return (
    <>
      <div className="thr-h">
        <button className="ib back" onClick={onBack} aria-label="Back"><Icon n="back" /></button>
        {other && (
          <>
            <Link href={`/${other.username}`}><Avatar u={other} size={42} ring={other.hasStory ? "new" : undefined} /></Link>
            <div style={{ flex: 1, minWidth: 0 }}>
              <Link href={`/${other.username}`}><b>{other.name}<VB show={other.verified} /></b></Link>
              <small className="sub" style={{ display: "block" }}>{typing ? "typing…" : "@" + other.username}</small>
            </div>
            <Link href={`/${other.username}`} className="btn sm">Profile</Link>
            <CallPanel chatId={chatId} meId={me.id} other={other} />
          </>
        )}
      </div>
      <div className="msgs" ref={box} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90; }}>
        {!msgs ? (
          loadError ? (
            <Empty icon="alert" title="Couldn't load messages" sub={loadError}>
              <button type="button" className="btn lime" style={{ marginTop: 12 }} onClick={() => { setLoadError(""); void load(true).then(onChanged); }}>Try again</button>
            </Empty>
          ) : (
            <Spinner />
          )
        ) : msgs.length === 0 ? (
          <Empty icon="message" title="Hello bolo!" sub={other ? `${other.name} Send the first message to` : ""} />
        ) : (
          msgs.map((m, i) => {
            const mine = m.senderId === me.id;
            const tight = i > 0 && msgs[i - 1].senderId === m.senderId;
            return (
              <div key={m.id}>
                <Bubble m={m} mine={mine} tight={tight} onReact={(e) => react(m, e)} onDelete={() => del(m)} />
                {lastMine?.id === m.id && <div className="seen">{m.readAt ? `Seen · ${timeAgo(m.readAt)}` : "Sent"}</div>}
              </div>
            );
          })
        )}
        {typing && <div className="typing" aria-label="typing"><i /><i /><i /></div>}
      </div>
      <form className="composer" onSubmit={sendText}>
        <button type="button" className="ib" aria-label="Send photo" onClick={() => file.current?.click()}><Icon n="image" /></button>
        <input ref={file} type="file" hidden accept="image/*,video/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) sendFile(f); e.target.value = ""; }} />
        <input className="inp" placeholder="Write a message…" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} aria-label="Message" />
        <button className="ib lime" aria-label="Send" disabled={!text.trim() || sending}>
          <Icon n="send" />
        </button>
      </form>
    </>
  );
}

function MessagesInner() {
  const { me, chatSearch, setChatSearch } = useApp();
  const router = useRouter();
  const sp = useSearchParams();
  const [chats, setChats] = useState<ChatDTO[] | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const [newChat, setNewChat] = useState(false);
  const [q, setQ] = useState("");
  const threadHistoryKey = useRef<string | null>(null);

  const openThread = useCallback((id: number) => {
    setActive(id);
    if (window.matchMedia("(max-width: 900px)").matches) {
      const existing = threadHistoryKey.current;
      if (existing) {
        window.history.replaceState({ ...(window.history.state ?? {}), __pixoraThread: existing }, "", window.location.href);
      } else {
        const key = "pixora-thread-" + id + "-" + Date.now();
        threadHistoryKey.current = key;
        window.history.pushState({ ...(window.history.state ?? {}), __pixoraThread: key }, "", window.location.href);
      }
    }
  }, []);

  const closeThread = useCallback(() => {
    const key = threadHistoryKey.current;
    if (key && window.history.state?.__pixoraThread === key) {
      window.history.back();
    } else {
      threadHistoryKey.current = null;
      setActive(null);
    }
  }, []);

  useEffect(() => {
    const onPop = () => {
      if (threadHistoryKey.current) {
        threadHistoryKey.current = null;
        setActive(null);
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const loadChats = useCallback(
    () =>
      api<{ items: ChatDTO[] }>("/chats")
        .then((d) =>
          setChats((prev) => {
            // Keep the list stable between polls when nothing changed so the
            // whole chat pane does not re-render every few seconds.
            if (prev && prev.length === d.items.length) {
              let same = true;
              for (let i = 0; i < prev.length; i++) {
                const a = prev[i];
                const b = d.items[i];
                if (
                  a.id !== b.id || a.name !== b.name || a.username !== b.username || a.avatarUrl !== b.avatarUrl ||
                  a.verified !== b.verified || a.body !== b.body || a.kind !== b.kind || a.lastSender !== b.lastSender ||
                  a.lastAt !== b.lastAt || a.unread !== b.unread || a.hasStory !== b.hasStory
                ) {
                  same = false;
                  break;
                }
              }
              if (same) return prev;
            }
            return d.items;
          }),
        )
        .catch(() => setChats((prev) => prev ?? [])),
    [],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadChats();
    const iv = setInterval(() => !document.hidden && loadChats(), 6000);
    return () => clearInterval(iv);
  }, [loadChats]);

  const u = sp.get("u");
  useEffect(() => {
    if (!u) return;
    api<{ id: number }>("/chats", { body: { username: u } })
      .then((c) => {
        window.history.replaceState(window.history.state ?? {}, "", "/messages");
        openThread(c.id);
        loadChats();
      })
      .catch(() => {})
      .finally(() => router.replace("/messages"));
  }, [u, router, loadChats, openThread]);

  const query = chatSearch.trim().toLowerCase();
  const list = (chats ?? []).filter((c) =>
    !query || `${c.name} ${c.username} ${preview(c, me.id)}`.toLowerCase().includes(query),
  );

  return (
    <div className={"chat" + (active ? " open" : "")}>
      <aside className="cl lite rise">
        <div className="row" style={{ justifyContent: "space-between", padding: "4px 6px 10px" }}>
          <h1 style={{ fontSize: 20 }}>Pixora</h1>
          <button className="ib lime" onClick={() => setNewChat(true)} aria-label="New message"><Icon n="edit" /></button>
        </div>
        <NotesTray />
        <div className="search chat-search chat-list-search" role="search">
          <Icon n="search" />
          <input
            type="search"
            value={chatSearch}
            onChange={(event) => setChatSearch(event.target.value)}
            placeholder="Search chats…"
            aria-label="Search conversations"
            autoComplete="off"
          />
          {chatSearch && <button type="button" className="chat-search-clear" aria-label="Clear chat search" onClick={() => setChatSearch("")}><Icon n="x" size={15} /></button>}
        </div>
        <div className="cl-s">
          {!chats ? (
            <Spinner />
          ) : list.length === 0 ? (
            <Empty icon="message" title="No conversations yet" sub="Start a conversation with someone.">
              <button className="btn lime" style={{ marginTop: 12 }} onClick={() => setNewChat(true)}>Send a message</button>
            </Empty>
          ) : (
            list.map((c, i) => (
              <div
                key={c.id}
                className={"li chat-person" + (active === c.id ? " on" : "")}
                style={{ ["--i" as string]: Math.min(i, 10) }}
                onClick={() => {
                  openThread(c.id);
                  setChats((l) => (l ?? []).map((x) => (x.id === c.id ? { ...x, unread: 0 } : x)));
                }}
              >
                <Avatar u={c} size={50} ring={c.hasStory ? "new" : undefined} />
                <p>
                  <b style={{ fontWeight: c.unread ? 700 : 600 }}>{c.name}<VB show={c.verified} /></b>
                  <small style={{ color: c.unread ? "var(--tx)" : undefined, fontWeight: c.unread ? 600 : 400 }}>{preview(c, me.id)}</small>
                </p>
                <div style={{ display: "grid", justifyItems: "end", gap: 4 }}>
                  <small style={{ color: "var(--mu)", fontSize: 11 }}>{timeAgo(c.lastAt)}</small>
                  {c.unread > 0 && <span className="unr">{c.unread}</span>}
                </div>
              </div>
            ))
          )}
        </div>
      </aside>
      <section className="thr lite rise" style={{ ["--i" as string]: 1 }}>
        {active ? (
          <Thread key={active} chatId={active} onBack={closeThread} onChanged={loadChats} />
        ) : (
          <div style={{ flex: 1, display: "grid", placeItems: "center" }}>
            <Empty icon="mail" title="Your conversations will appear here" sub="Start a conversation with someone you follow." />
          </div>
        )}
      </section>
      {newChat && <NewChat onPick={(id) => { openThread(id); loadChats(); }} onClose={() => setNewChat(false)} />}
    </div>
  );
}

export default function MessagesPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <MessagesInner />
    </Suspense>
  );
}
