"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, compressImage, timeAgo, uploadFile } from "@/lib/client";
import { useBackLayer } from "@/lib/backStack";
import type { ChatDTO, MessageDTO, UserLite } from "@/lib/types";
import { useApp } from "@/components/app";
import { Avatar, Empty, Icon, Menu, Modal, Spinner, VB } from "@/components/ui";
import CallPanel from "@/components/CallPanel";

const isBig = (t: string) => t.length <= 8 && t.length > 0 && !/[A-Za-z0-9\u0900-\u097F]/.test(t);

function preview(c: ChatDTO, me: number) {
  const mine = c.lastSender === me;
  const b = c.kind === "image" ? "Photo" : c.kind === "video" ? "Video" : c.kind === "post" ? "Shared a post" : c.kind === "audio" ? "Shared audio" : c.kind === "story" ? "Replied to story" : c.body || "New chat";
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

let notesCache: NoteDTO[] | null = null;

function NotesTray() {
  const { me, toast } = useApp();
  const [notes, setNotes] = useState<NoteDTO[] | null>(() => notesCache);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [viewing, setViewing] = useState<NoteDTO | null>(null);
  const mine = notes?.find((note) => note.isMe) ?? null;
  const others = (notes ?? []).filter((note) => !note.isMe);

  const load = useCallback(async () => {
    try {
      const data = await api<{ items: NoteDTO[] }>("/notes");
      notesCache = data.items;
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
    }, 20_000);
    const onRefresh = () => void load();
    window.addEventListener("gs:refresh", onRefresh);
    window.addEventListener("gs:notes", onRefresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("gs:refresh", onRefresh);
      window.removeEventListener("gs:notes", onRefresh);
    };
  }, [load]);

  const save = () => {
    const text = draft.trim();
    if (!text) {
      toast("Write a note first.");
      return;
    }
    const prev = notes;
    const now = new Date();
    const optimistic: NoteDTO = {
      id: -Date.now(),
      userId: me.id,
      username: me.username,
      name: me.name,
      avatarUrl: me.avatarUrl,
      verified: me.verified,
      text,
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 24 * 3600 * 1000).toISOString(),
      isMe: true,
    };
    const next = [optimistic, ...(notes ?? []).filter((note) => !note.isMe)];
    notesCache = next;
    setNotes(next);
    setEditing(false);
    toast("Note shared for 24 hours.");
    api<{ note?: { id: number } }>("/notes", { body: { text } })
      .then(() => {
        window.dispatchEvent(new Event("gs:notes"));
        void load();
      })
      .catch((error) => {
        notesCache = prev;
        setNotes(prev);
        toast((error as Error).message);
      });
  };

  const remove = () => {
    const prev = notes;
    const next = (notes ?? []).filter((note) => !note.isMe);
    notesCache = next;
    setNotes(next);
    setEditing(false);
    toast("Note deleted.");
    api("/notes", { method: "DELETE" })
      .then(() => window.dispatchEvent(new Event("gs:notes")))
      .catch((error) => {
        notesCache = prev;
        setNotes(prev);
        toast((error as Error).message);
      });
  };

  return (
    <>
      <section className="notes-tray" aria-label="Notes">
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


type GroupMemberDTO = UserLite & { role: "admin" | "member"; joinedAt?: string };
function CreateGroup({ onPick, onClose }: { onPick: (id: number) => void; onClose: () => void }) {
  const { toast } = useApp();
  const [title, setTitle] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserLite[] | null>(null);
  const [selected, setSelected] = useState<UserLite[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    const timer = window.setTimeout(() => {
      const request = query.trim()
        ? api<{ users: UserLite[] }>("/search?q=" + encodeURIComponent(query.trim())).then((d) => d.users)
        : api<{ items: UserLite[] }>("/share/targets").then((d) => d.items);
      request.then((items) => { if (alive) setResults(items.filter((u) => !selected.some((s) => s.id === u.id))); })
        .catch(() => { if (alive) setResults([]); });
    }, 180);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [query, selected]);
  const create = async () => {
    if (!selected.length || busy) return;
    setBusy(true);
    try {
      const result = await api<{ id: number }>("/groups", { body: { title, userIds: selected.map((u) => u.id) } });
      window.dispatchEvent(new Event("gs:chats"));
      toast("Group created.");
      onPick(result.id);
      onClose();
    } catch (error) {
      toast((error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal onClose={onClose} title="Create group" width={460}>
      <div style={{ padding: "12px 16px", display: "grid", gap: 12 }}>
        <input className="inp" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} placeholder="Group name (optional)" aria-label="Group name" />
        <input className="inp" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search people to add…" aria-label="Search people to add" />
        {selected.length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
          {selected.map((u) => <button type="button" className="btn sm lime" key={u.id} onClick={() => setSelected((v) => v.filter((x) => x.id !== u.id))}>{u.username} ×</button>)}
        </div>}
        <div style={{ maxHeight: "42dvh", minHeight: 150, overflowY: "auto" }}>
          {!results ? <Spinner /> : results.length === 0 ? <p className="sub" style={{ padding: 18, textAlign: "center" }}>No more people found.</p> : results.map((u) => (
            <button type="button" className="li" key={u.id} style={{ width: "100%", textAlign: "left", border: 0, background: "transparent" }} onClick={() => setSelected((v) => [...v, u])}>
              <Avatar u={u} size={40} /><span style={{ flex: 1 }}><b>{u.username}<VB show={u.verified} /></b><small>{u.name}</small></span><Icon n="plus-circle" size={18} />
            </button>
          ))}
        </div>
        <button type="button" className="btn lime" disabled={!selected.length || busy} onClick={() => void create()}>{busy ? "Creating…" : "Create group · " + selected.length + " selected"}</button>
      </div>
    </Modal>
  );
}

function GroupDetails({ groupId, onClose, onLeave }: { groupId: number; onClose: () => void; onLeave: () => void }) {
  const { me, toast } = useApp();
  const [title, setTitle] = useState("");
  const [members, setMembers] = useState<GroupMemberDTO[] | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserLite[]>([]);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const data = await api<{ group: { title: string; isAdmin: boolean }; members: GroupMemberDTO[] }>("/groups/" + groupId);
    setTitle(data.group.title);
    setIsAdmin(data.group.isAdmin);
    setMembers(data.members);
  }, [groupId]);
  useEffect(() => {
    let alive = true;
    api<{ group: { title: string; isAdmin: boolean }; members: GroupMemberDTO[] }>("/groups/" + groupId)
      .then((data) => {
        if (!alive) return;
        setTitle(data.group.title);
        setIsAdmin(data.group.isAdmin);
        setMembers(data.members);
      })
      .catch((error) => { if (alive) toast((error as Error).message); });
    return () => { alive = false; };
  }, [groupId, toast]);
  useEffect(() => {
    let alive = true;
    if (!query.trim()) return;
    const timer = window.setTimeout(() => {
      api<{ users: UserLite[] }>("/search?q=" + encodeURIComponent(query.trim()))
        .then((d) => { if (alive) setResults(d.users.filter((u) => !members?.some((m) => m.id === u.id))); })
        .catch(() => { if (alive) setResults([]); });
    }, 180);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [query, members]);
  const save = async () => {
    try {
      await api("/groups/" + groupId, { method: "PATCH", body: { title } });
      toast("Group name updated.");
      window.dispatchEvent(new Event("gs:chats"));
    } catch (e) { toast((e as Error).message); }
  };
  const add = async (user: UserLite) => {
    setBusy(true);
    try {
      await api("/groups/" + groupId + "/members", { body: { userIds: [user.id] } });
      setQuery("");
      await load();
      toast("Added @" + user.username + ".");
      window.dispatchEvent(new Event("gs:chats"));
    } catch (e) { toast((e as Error).message); }
    finally { setBusy(false); }
  };
  const remove = async (userId: number) => {
    setBusy(true);
    try {
      await api("/groups/" + groupId + "/members/" + userId, { method: "DELETE" });
      if (userId === me.id) { onClose(); onLeave(); return; }
      await load();
      window.dispatchEvent(new Event("gs:chats"));
    } catch (e) { toast((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <Modal onClose={onClose} title="Group details" width={460}>
      <div style={{ padding: "12px 16px", display: "grid", gap: 12, maxHeight: "72dvh", overflowY: "auto" }}>
        {isAdmin ? <div style={{ display: "flex", gap: 8 }}><input className="inp" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} aria-label="Group name" /><button className="btn lime" onClick={() => void save()}>Save</button></div> : <h3>{title}</h3>}
        <b>Members · {members?.length ?? "…"}</b>
        {!members ? <Spinner /> : members.map((u) => (
          <div className="li" key={u.id}>
            <Avatar u={u} size={38} />
            <p style={{ flex: 1 }}><b>{u.name}</b><small>@{u.username} · {u.role}</small></p>
            {(isAdmin || u.id === me.id) && <button type="button" className="btn sm" disabled={busy} onClick={() => void remove(u.id)}>{u.id === me.id ? "Leave" : "Remove"}</button>}
          </div>
        ))}
        {isAdmin && <>
          <b>Add people</b>
          <input className="inp" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search people…" aria-label="Search group members" />
          {query.trim() && results.map((u) => <button type="button" className="li" key={u.id} disabled={busy} onClick={() => void add(u)}><Avatar u={u} size={36} /><span style={{ flex: 1, textAlign: "left" }}><b>{u.username}</b><small>{u.name}</small></span><Icon n="plus" size={16} /></button>)}
        </>}
      </div>
    </Modal>
  );
}

const MSG_REACTIONS = ["❤️", "😂", "😮", "😢", "🔥", "👍", "🙏"];
const reactionChar = (emoji: string) => (emoji === "heart" ? "❤️" : emoji);

function Bubble({ m, mine, tight, onReact, onDelete, onActions }: { m: MessageDTO; mine: boolean; tight: boolean; onReact: (e: string | null) => void; onDelete: () => void; onActions: () => void }) {
  const reactions = m.reactions ?? [];
  const liked = reactions.some((reaction) => reaction.userId !== undefined);
  const media = m.kind === "image" || m.kind === "video" || m.kind === "post" || m.kind === "audio";
  const audioCard = m.kind === "audio" ? (() => {
    try {
      const value = JSON.parse(m.body) as { key?: unknown; title?: unknown };
      return typeof value.key === "string" && typeof value.title === "string" ? { key: value.key, title: value.title } : null;
    } catch { return null; }
  })() : null;
  const timer = useRef<number | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const clear = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);
  useEffect(() => clear, [clear]);
  const onTouchStart = (event: React.TouchEvent) => {
    if (event.touches.length !== 1) return;
    const touch = event.touches[0];
    start.current = { x: touch.clientX, y: touch.clientY };
    clear();
    timer.current = window.setTimeout(() => {
      timer.current = null;
      onActions();
    }, 430);
  };
  const onTouchMove = (event: React.TouchEvent) => {
    const from = start.current;
    if (!from) return;
    const touch = event.touches[0];
    if (Math.abs(touch.clientX - from.x) > 9 || Math.abs(touch.clientY - from.y) > 9) clear();
  };
  return (
    <div className={"mrow" + (mine ? " me" : "")} style={{ marginBottom: liked ? 14 : 0, marginTop: tight ? 0 : 6 }}>
      <div
        className={"mb2" + (media ? " media" : "") + (m.kind === "post" ? " post-share" : "") + (m.kind === "text" && isBig(m.body) ? " big" : "") + (tight ? " tight" : "")}
        onDoubleClick={() => onReact(liked ? null : "heart")}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={clear}
        onTouchCancel={clear}
      >
        {m.kind === "image" && m.mediaUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={m.mediaUrl} alt="Sent photo" loading="lazy" decoding="async" />
        )}
        {m.kind === "video" && m.mediaUrl && <video src={m.mediaUrl} controls playsInline preload="metadata" />}
        {m.kind === "post" &&
          (m.post ? (
            <Link href={"/p/" + m.post.id} className={"shp" + (m.post.kind === "reel" ? " shp-reel" : m.post.aspect === "4:5" ? " shp-45" : "")}>
              <span className="shp-media">
                {m.post.url && (m.post.type === "video" ? <video src={m.post.url + "#t=0.5"} muted playsInline preload="metadata" /> : /* eslint-disable-next-line @next/next/no-img-element */ <img src={m.post.url} alt="" loading="lazy" decoding="async" />)}
                {m.post.kind === "reel" && <span className="shp-play"><Icon n="play" size={20} fill /></span>}
              </span>
              <span className="shp-info">
                <small><Icon n={m.post.kind === "reel" ? "play" : "image"} size={12} /> {m.post.kind === "reel" ? "Reel" : "Post"}</small>
                <span><b>@{m.post.username}</b> {m.post.caption}</span>
              </span>
            </Link>
          ) : (
            <i style={{ opacity: 0.7 }}>This post is no longer available</i>
          ))}
        {m.kind === "audio" && (
          audioCard ? (
            <Link href={"/audio/" + encodeURIComponent(audioCard.key)} className="shp-audio">
              {m.mediaUrl
                ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={m.mediaUrl} alt="" />
                : <span className="shp-audio-fallback"><Icon n="music" size={22} /></span>}
              <span><small>Audio</small><b>{audioCard.title}</b></span>
              <Icon n="chevron-right" size={16} />
            </Link>
          ) : <span className="mb2-text">Shared audio</span>
        )}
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
        {reactions.length > 0 && (
          <span className="rx" aria-label="Reactions">
            {reactions.slice(0, 4).map((reaction, i) => (
              <em key={i}>{reactionChar(reaction.emoji)}</em>
            ))}
          </span>
        )}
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

function Thread({ chatId, chat, onBack, onChanged }: { chatId: number; chat: ChatDTO; onBack: () => void; onChanged: () => void }) {
  const { me, toast } = useApp();
  const router = useRouter();
  const isGroup = chat.isGroup === true;
  const requestPending = !isGroup && chat.requestStatus === "pending";
  const requestDeclined = !isGroup && chat.requestStatus === "declined";
  const groupId = Math.abs(chatId);
  const [groupDetails, setGroupDetails] = useState(false);
  const [actionMsg, setActionMsg] = useState<MessageDTO | null>(null);
  const [chatMenu, setChatMenu] = useState(false);
  const [chatMuted, setChatMuted] = useState(() => {
    try {
      return (JSON.parse(localStorage.getItem("gs-muted-chats") || "[]") as number[]).includes(chatId);
    } catch {
      return false;
    }
  });
  const cachedThread = threadCache.get(chatId);
  const [msgs, setMsgs] = useState<MessageDTO[] | null>(() => cachedThread?.messages ?? null);
  const [other, setOther] = useState<(UserLite & { hasStory?: boolean }) | null>(() => cachedThread?.other ?? null);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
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
      const endpoint = isGroup ? "/groups/" + groupId + "/messages" + (incremental ? "?after=" + after : "") : "/chats/" + chatId + "/messages" + (incremental ? "?after=" + after : "");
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
  }, [chatId, toast, isGroup, groupId]);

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
    stick.current = true;
    try {
      const endpoint = isGroup ? "/groups/" + groupId + "/messages" : "/chats/" + chatId + "/messages";
      const result = await api<{ message: Partial<MessageDTO> & { id: number; senderId: number; kind: string; createdAt: string | Date } }>(endpoint, { body: b });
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
        senderName: raw.senderName,
        senderUsername: raw.senderUsername,
        senderAvatarUrl: raw.senderAvatarUrl ?? null,
      };
      latestMessageId.current = Math.max(latestMessageId.current, saved.id);
      setMsgs((current) => {
        const merged = (current ?? []).filter((message) => message.id !== saved.id && message.id !== optimisticId);
        merged.push(saved);
        merged.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id);
        return merged;
      });
      onChanged();
      window.dispatchEvent(new Event("gs:chats"));
      window.dispatchEvent(new Event("gs:counts"));
      void load();
      return true;
    } catch (e) {
      toast((e as Error).message);
      return false;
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
    window.dispatchEvent(new Event("gs:chats"));
    const sent = await post({ kind: "text", body: t }, optimisticId);
    if (!sent) {
      setMsgs((l) => (l ?? []).filter((m) => m.id !== optimisticId));
      setText(t);
    }
  };
  const sendFile = async (f: File) => {
    try {
      const up = await uploadFile(f.type.startsWith("image/") ? await compressImage(f, 1280) : f);
      await post({ kind: up.type, mediaUrl: up.url });
    } catch (e) {
      toast((e as Error).message);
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
      await api(isGroup ? "/group-messages/" + m.id + "/react" : "/messages/" + m.id + "/react", { body: { emoji } });
    } catch (e) {
      setMsgs((items) => (items ?? []).map((item) => item.id === m.id ? { ...item, reactions: current } : item));
      toast((e as Error).message);
    }
  };
  const del = async (m: MessageDTO) => {
    setMsgs((l) => (l ?? []).filter((x) => x.id !== m.id));
    await api(isGroup ? "/group-messages/" + m.id : "/messages/" + m.id, { method: "DELETE" }).catch(() => {});
    onChanged();
  };

  const respondToRequest = async (action: "accept" | "decline") => {
    try {
      await api("/chats/" + chatId + "/request/" + action, { method: "POST" });
      toast(action === "accept" ? "Message request accepted." : "Message request declined.");
      onChanged();
      if (action === "decline") onBack();
    } catch (error) {
      toast((error as Error).message);
    }
  };

  const lastMine = [...(msgs ?? [])].reverse().find((m) => m.senderId === me.id && m.id > 0);

  return (
    <>
      <div className="thr-h">
        <button className="ib back" onClick={onBack} aria-label="Back"><Icon n="back" /></button>
        {isGroup ? (
          <>
            <span className="group-chat-avatar"><Icon n="users" size={20} /></span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <b>{chat.name}</b>
              <small className="sub" style={{ display: "block" }}>Group · {chat.memberCount ?? " "} members</small>
            </div>
            <button className="ib" type="button" aria-label="Group details" onClick={() => setGroupDetails(true)}><Icon n="more" /></button>
          </>
        ) : other && (
          <>
            <Link href={`/${other.username}`}><Avatar u={other} size={42} ring={other.hasStory ? "new" : undefined} /></Link>
            <div style={{ flex: 1, minWidth: 0 }}>
              <Link href={`/${other.username}`}><b>{other.name}<VB show={other.verified} /></b></Link>
              <small className="sub" style={{ display: "block" }}>{typing ? "typing…" : "@" + other.username}</small>
            </div>
            <Link href={`/${other.username}`} className="btn sm">Profile</Link>
            <CallPanel chatId={chatId} meId={me.id} other={other} />
            <button className="ib" aria-label="Chat actions" onClick={() => setChatMenu(true)}><Icon n="more" /></button>
          </>
        )}
      </div>
      {requestPending && (
        <section className="message-request-banner" aria-label="Message request">
          <div>
            <b>Message request</b>
            <p className="sub">This person wants to chat with you. Accept to reply and move this conversation to All.</p>
          </div>
          <div className="message-request-actions">
            <button type="button" className="btn lime" onClick={() => void respondToRequest("accept")}>Accept</button>
            <button type="button" className="btn" onClick={() => void respondToRequest("decline")}>Delete</button>
          </div>
        </section>
      )}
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
                {isGroup && (i === 0 || msgs[i - 1].senderId !== m.senderId) && <small className="sub group-sender">{m.senderName ?? m.senderUsername ?? "Member"}</small>}
                <Bubble m={m} mine={mine} tight={tight} onReact={(e) => react(m, e)} onDelete={() => del(m)} onActions={() => setActionMsg(m)} />
                {lastMine?.id === m.id && <div className="seen">{m.readAt ? `Seen · ${timeAgo(m.readAt)}` : "Sent"}</div>}
              </div>
            );
          })
        )}
        {typing && <div className="typing" aria-label="typing"><i /><i /><i /></div>}
      </div>
      {requestDeclined && (
        <section className="message-request-banner" aria-label="Declined message request">
          <div>
            <b>Message request declined</b>
            <p className="sub">This conversation cannot receive new messages.</p>
          </div>
        </section>
      )}
      {!requestPending && !requestDeclined && (
        <form className="composer" onSubmit={sendText}>
          <button type="button" className="ib" aria-label="Send photo" onClick={() => file.current?.click()}><Icon n="image" /></button>
          <input ref={file} type="file" hidden accept="image/*,video/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) sendFile(f); e.target.value = ""; }} />
          <input className="inp" placeholder="Write a message…" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} aria-label="Message" />
          <button className="ib lime" aria-label="Send" disabled={!text.trim()}>
            <Icon n="send" />
          </button>
        </form>
      )}
      {actionMsg && (
        <Modal onClose={() => setActionMsg(null)} title="Message" width={380}>
          <div className="msg-actions">
            <div className="msg-react-row" role="group" aria-label="React to message">
              {MSG_REACTIONS.map((emoji) => {
                const myReaction = actionMsg.reactions?.find((reaction) => reaction.userId === me.id);
                const mineNow = reactionChar(myReaction?.emoji ?? "") === emoji;
                return (
                  <button
                    key={emoji}
                    type="button"
                    className={mineNow ? "on" : ""}
                    onClick={() => {
                      react(actionMsg, mineNow ? null : emoji);
                      setActionMsg(null);
                    }}
                  >
                    {emoji}
                  </button>
                );
              })}
            </div>
            <div className="msg-action-list">
              {actionMsg.senderId === me.id && (
                <button type="button" className="red" onClick={() => { del(actionMsg); setActionMsg(null); }}>
                  <Icon n="trash" size={15} /> Unsend message
                </button>
              )}
              {other && (
                <button type="button" onClick={() => { setActionMsg(null); router.push(`/${other.username}`); }}>
                  <Icon n="user" size={15} /> View @{other.username}
                </button>
              )}
              {other && actionMsg.senderId !== me.id && (
                <button
                  type="button"
                  className="red"
                  onClick={() => { setActionMsg(null); router.push(`/${other.username}`); }}
                >
                  <Icon n="at" size={15} /> Open chat options
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}
      {isGroup && groupDetails && <GroupDetails groupId={groupId} onClose={() => setGroupDetails(false)} onLeave={() => { window.dispatchEvent(new Event("gs:chats")); onBack(); }} />}
      {chatMenu && other && (
        <Menu
          onClose={() => setChatMenu(false)}
          items={[
            { label: "View profile", run: () => router.push(`/${other.username}`) },
            {
              label: chatMuted ? "Unmute notifications" : "Mute notifications",
              run: () => {
                const next = !chatMuted;
                setChatMuted(next);
                try {
                  const current = JSON.parse(localStorage.getItem("gs-muted-chats") || "[]") as number[];
                  const updated = next ? Array.from(new Set([...current, chatId])) : current.filter((id) => id !== chatId);
                  localStorage.setItem("gs-muted-chats", JSON.stringify(updated));
                } catch {}
                toast(next ? "Chat muted" : "Chat unmuted");
              },
            },
            {
              label: "Report account",
              run: async () => {
                await api(`/users/${encodeURIComponent(other.username)}/report`, { body: { reason: "message" } }).catch(() => {});
                toast("Report submitted");
              },
            },
            {
              label: "Block account",
              red: true,
              run: async () => {
                try {
                  await api(`/users/${encodeURIComponent(other.username)}/block`, { body: { on: true } });
                  toast(`@${other.username} blocked`);
                  window.dispatchEvent(new Event("gs:refresh"));
                  onBack();
                } catch (error) {
                  toast((error as Error).message);
                }
              },
            },
          ]}
        />
      )}
    </>
  );
}

function MessagesInner() {
  const { me, counts, chatSearch, setChatSearch, toast } = useApp();
  const router = useRouter();
  const sp = useSearchParams();
  const [chats, setChats] = useState<ChatDTO[] | null>(() => chatListCache);
  const [active, setActive] = useState<number | null>(null);
  const [newChat, setNewChat] = useState(false);
  const [newGroup, setNewGroup] = useState(false);
  const [inboxTab, setInboxTab] = useState<"all" | "general" | "requests">("all");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sortBy, setSortBy] = useState<"recent" | "unread" | "name">("recent");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [chatMenu, setChatMenu] = useState<ChatDTO | null>(null);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressFired = useRef(false);

  // An open conversation is its own history entry, so Back returns to the chat list.
  useBackLayer(active !== null, () => setActive(null));

  const openThread = useCallback((id: number) => {
    setActive(id);
  }, []);

  const closeThread = useCallback(() => {
    setActive(null);
  }, []);

  const loadChats = useCallback(
    () =>
      api<{ items: ChatDTO[] }>("/chats")
        .then((d) => {
          chatListCache = d.items;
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
                  a.lastAt !== b.lastAt || a.unread !== b.unread || a.hasStory !== b.hasStory ||
                  a.rel !== b.rel || a.theyFollow !== b.theyFollow || a.folder !== b.folder || a.requestStatus !== b.requestStatus ||
                  a.isGroup !== b.isGroup || a.memberCount !== b.memberCount
                ) {
                  same = false;
                  break;
                }
              }
              if (same) return prev;
            }
            return d.items;
          });
        })
        .catch(() => setChats((prev) => prev ?? [])),
    [],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadChats();
    const iv = setInterval(() => !document.hidden && loadChats(), 4000);
    const onRefresh = () => void loadChats();
    const onFollow = (event: Event) => {
      const detail = (event as CustomEvent<{ username: string; rel: ChatDTO["rel"] }>).detail;
      if (!detail) return;
      setChats((list) => {
        if (!list) return list;
        let changed = false;
        const next = list.map((c) => {
          if (c.username.toLowerCase() !== detail.username || c.rel === detail.rel) return c;
          changed = true;
          return { ...c, rel: detail.rel };
        });
        if (changed) chatListCache = next;
        return changed ? next : list;
      });
    };
    window.addEventListener("gs:refresh", onRefresh);
    window.addEventListener("gs:chats", onRefresh);
    window.addEventListener("gs:follow", onFollow);
    return () => {
      clearInterval(iv);
      window.removeEventListener("gs:refresh", onRefresh);
      window.removeEventListener("gs:chats", onRefresh);
      window.removeEventListener("gs:follow", onFollow);
    };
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

  const unreadFor = (bucket: "all" | "general" | "requests") =>
    (chats ?? []).filter((c) => {
      if (bucket === "requests") return c.requestStatus === "pending" && c.unread > 0;
      if (c.requestStatus === "pending" || c.requestStatus === "declined") return false;
      if (bucket === "general") return !c.isGroup && c.folder === "general" && c.unread > 0;
      return c.unread > 0;
    }).length;

  const query = chatSearch.trim().toLowerCase();
  const list = useMemo(() => {
    let rows = (chats ?? []).filter((c) => {
      if (inboxTab === "requests") return c.requestStatus === "pending";
      if (c.requestStatus === "pending" || c.requestStatus === "declined") return false;
      if (inboxTab === "general") return !c.isGroup && c.folder === "general";
      return true;
    });
    if (query) rows = rows.filter((c) => `${c.name} ${c.username} ${preview(c, me.id)}`.toLowerCase().includes(query));
    if (unreadOnly) rows = rows.filter((c) => c.unread > 0);
    if (verifiedOnly) rows = rows.filter((c) => c.verified);
    const sorted = [...rows];
    if (sortBy === "unread") {
      sorted.sort((a, b) => (b.unread > 0 ? 1 : 0) - (a.unread > 0 ? 1 : 0) || new Date(b.lastAt).getTime() - new Date(a.lastAt).getTime());
    } else if (sortBy === "name") {
      sorted.sort((a, b) => (a.name || a.username).localeCompare(b.name || b.username));
    } else {
      sorted.sort((a, b) => new Date(b.lastAt).getTime() - new Date(a.lastAt).getTime());
    }
    return sorted;
  }, [chats, inboxTab, me.id, query, sortBy, unreadOnly, verifiedOnly]);

  const filtersActive = sortBy !== "recent" || unreadOnly || verifiedOnly;
  const updateFolder = async (chatId: number, folder: "all" | "general") => {
    try {
      await api("/chats/" + chatId + "/folder", { method: "PATCH", body: { folder } });
      await loadChats();
    } catch (error) {
      toast((error as Error).message);
    }
  };
  const cancelLongPress = () => {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    longPressTimer.current = null;
  };
  const respondInList = async (chatId: number, action: "accept" | "decline") => {
    try {
      await api("/chats/" + chatId + "/request/" + action, { method: "POST" });
      await loadChats();
      if (action === "accept") toast("Message request accepted.");
    } catch (error) {
      toast((error as Error).message);
    }
  };
  const emptyCopy = inboxTab === "requests"
    ? { title: "No message requests", sub: "New messages from people who want to chat with you will appear here." }
    : inboxTab === "general"
      ? { title: "Nothing in General", sub: "Move a conversation to General to keep it here." }
      : { title: "No conversations yet", sub: "Start a conversation with someone." };

  return (
    <div className={"chat" + (active ? " open" : "")}>
      <aside className="cl lite rise">
        <div className="mhead">
          <button type="button" className="ib lime" onClick={() => setNewChat(true)} aria-label="New message"><Icon n="edit" /></button>
          <button type="button" className="ib" onClick={() => setNewGroup(true)} aria-label="Create group"><Icon n="users" /></button>
          <button type="button" className="mhead-user" onClick={() => router.push(`/${me.username}`)} aria-label="Your profile">
            <span>{me.username}</span>
            <Icon n="chevron-down" size={16} />
          </button>
          <div className="mhead-actions">
            <button type="button" className="ib mhead-bell" onClick={() => router.push("/activity")} aria-label="Notifications">
              <Icon n="bell" />
              {counts.notifications > 0 && <i className="badge">{counts.notifications > 9 ? "9+" : counts.notifications}</i>}
            </button>
          </div>
        </div>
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
        <NotesTray />
        <div className="inbox-chips" role="tablist" aria-label="Inbox filters">
          <button
            type="button"
            className={"inbox-filter-btn" + (filtersOpen ? " open" : "") + (filtersActive ? " active" : "")}
            onClick={() => setFiltersOpen((v) => !v)}
            aria-expanded={filtersOpen}
          >
            <Icon n="sliders" size={13} /> Filters <Icon n="chevron-down" size={11} />
          </button>
          {(["all", "general", "requests"] as const).map((key) => {
            const label = key === "all" ? "All" : key === "requests" ? "Requests" : "General";
            const unread = unreadFor(key);
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={inboxTab === key}
                className={"inbox-chip" + (inboxTab === key ? " on" : "")}
                onClick={() => setInboxTab(key)}
              >
                {key === "all" && unread > 0 && <i className="chip-dot" />}
                {label}
                {unread > 0 && <span className="chip-n">{unread}</span>}
              </button>
            );
          })}
        </div>
        {filtersOpen && (
          <div className="inbox-filter-panel">
            <div className="ifp-row">
              <span>Sort by</span>
              <div className="ifp-opts">
                {([["recent", "Recent"], ["unread", "Unread"], ["name", "Name"]] as const).map(([key, label]) => (
                  <button key={key} type="button" className={sortBy === key ? "on" : ""} onClick={() => setSortBy(key)}>{label}</button>
                ))}
              </div>
            </div>
            <div className="ifp-toggles">
              <button type="button" className={"ifp-toggle" + (unreadOnly ? " on" : "")} aria-pressed={unreadOnly} onClick={() => setUnreadOnly((v) => !v)}>Unread only</button>
              <button type="button" className={"ifp-toggle" + (verifiedOnly ? " on" : "")} aria-pressed={verifiedOnly} onClick={() => setVerifiedOnly((v) => !v)}>Verified only</button>
            </div>
          </div>
        )}
        <div className="cl-s">
          {!chats ? (
            <Spinner />
          ) : list.length === 0 ? (
            <Empty icon={inboxTab === "requests" ? "mail" : "message"} title={emptyCopy.title} sub={emptyCopy.sub}>
              {inboxTab === "all" && <button className="btn lime" style={{ marginTop: 12 }} onClick={() => setNewChat(true)}>Send a message</button>}
            </Empty>
          ) : (
            list.map((c, i) => (
              <div
                key={c.id}
                className={"li chat-person" + (active === c.id ? " on" : "")}
                style={{ ["--i" as string]: Math.min(i, 10) }}
                onClick={() => {
                  if (longPressFired.current) { longPressFired.current = false; return; }
                  openThread(c.id);
                  setChats((l) => (l ?? []).map((x) => (x.id === c.id ? { ...x, unread: 0 } : x)));
                }}
                onContextMenu={(event) => { event.preventDefault(); setChatMenu(c); }}
                onTouchStart={() => {
                  longPressFired.current = false;
                  cancelLongPress();
                  longPressTimer.current = setTimeout(() => { longPressFired.current = true; setChatMenu(c); }, 520);
                }}
                onTouchEnd={cancelLongPress}
                onTouchMove={cancelLongPress}
                onTouchCancel={cancelLongPress}
              >
                <Avatar u={c} size={52} ring={c.hasStory ? "new" : undefined} />
                <p>
                  <b className="chat-person-name" style={{ fontWeight: c.unread ? 700 : 600 }}>{c.name}<VB show={c.verified} /></b>
                  <small style={{ color: c.unread ? "var(--tx)" : undefined, fontWeight: c.unread ? 600 : 400 }}>
                    {preview(c, me.id)} · {timeAgo(c.lastAt)}
                  </small>
                </p>
                {c.unread > 0 && <span className="unr">{c.unread}</span>}
                {inboxTab === "requests" && <span className="chat-request-hint">New request</span>}
              </div>
            ))
          )}
        </div>
      </aside>
      {chatMenu && (
        <Menu onClose={() => setChatMenu(null)} items={[
          ...(chatMenu.requestStatus === "pending" ? [
            { label: "Accept request", run: async () => { await respondInList(chatMenu.id, "accept"); setChatMenu(null); } },
            { label: "Delete request", red: true, run: async () => { await respondInList(chatMenu.id, "decline"); setChatMenu(null); } },
          ] : [
            ...(!chatMenu.isGroup ? [{ label: chatMenu.folder === "general" ? "Move to All" : "Move to General", run: async () => { await updateFolder(chatMenu.id, chatMenu.folder === "general" ? "all" : "general"); setChatMenu(null); } }] : []),
            { label: "Open chat", run: () => { openThread(chatMenu.id); setChatMenu(null); } },
          ]),
        ]} />
      )}
      <section className="thr lite rise" style={{ ["--i" as string]: 1 }}>
        {active ? (
          <Thread key={active} chatId={active} chat={(chats ?? []).find((item) => item.id === active) ?? ({ id: active, userId: 0, username: "group", name: "Group", avatarUrl: null, verified: false, body: null, kind: null, lastSender: null, lastAt: new Date().toISOString(), unread: 0, hasStory: false, isGroup: active < 0 })} onBack={closeThread} onChanged={loadChats} />
        ) : (
          <div style={{ flex: 1, display: "grid", placeItems: "center" }}>
            <Empty icon="mail" title="Your conversations will appear here" sub="Start a conversation with someone you follow." />
          </div>
        )}
      </section>
      {newChat && <NewChat onPick={(id) => { openThread(id); loadChats(); }} onClose={() => setNewChat(false)} />}
      {newGroup && <CreateGroup onPick={(id) => { openThread(id); loadChats(); }} onClose={() => setNewGroup(false)} />}
    </div>
  );
}

export default function MessagesPage() {
  return (
    <Suspense fallback={null}>
      <MessagesInner />
    </Suspense>
  );
}
