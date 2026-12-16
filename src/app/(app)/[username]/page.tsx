"use client";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api, compact, GRADIENTS, timeAgo } from "@/lib/client";
import { useEvent, useInfinite } from "@/lib/hooks";
import type { PostDTO, Rel, StoryGroup } from "@/lib/types";
import { useApp } from "@/components/app";
import { PostGrid } from "@/components/Grid";
import { Liquid } from "@/components/Liquid";
import { Avatar, Empty, FollowBtn, Icon, Menu, Modal, Rich, Spinner, VB } from "@/components/ui";

type Profile = {
  id: number;
  username: string;
  name: string;
  bio: string;
  website: string;
  avatarUrl: string | null;
  isPrivate: boolean;
  verified: boolean;
  postCount: number;
  followers: number;
  following: number;
  rel: Rel;
  followsMe: boolean;
  blocked: boolean;
  hasStory: boolean;
  storyUnseen: boolean;
};
type HL = { id: number; title: string; coverUrl: string; bg: string };
type Arch = { id: number; url: string; type: string; text: string; bg: string; createdAt: string };

function HighlightMaker({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { toast } = useApp();
  const [items, setItems] = useState<Arch[] | null>(null);
  const [sel, setSel] = useState<number[]>([]);
  const [title, setTitle] = useState("");
  useEffect(() => {
    api<{ items: Arch[] }>("/stories/archive").then((d) => setItems(d.items)).catch(() => setItems([]));
  }, []);
  const save = async () => {
    try {
      await api("/highlights", { body: { title, storyIds: sel } });
      toast("Highlight ban gaya ⭐");
      onDone();
      onClose();
    } catch (e) {
      toast((e as Error).message);
    }
  };
  return (
    <Modal onClose={onClose} title="Naya highlight ⭐" width={520}>
      <div className="mb">
        <p className="sub" style={{ marginBottom: 10 }}>Apni purani vibes chuno jo profile pe hamesha rahengi</p>
        {!items ? <Spinner /> : items.length === 0 ? <p className="sub" style={{ textAlign: "center", padding: 24 }}>Abhi koi vibe nahi — pehle ek vibe daalo!</p> : (
          <div className="grid3" style={{ gridTemplateColumns: "repeat(4,1fr)" }}>
            {items.map((s) => {
              const on = sel.includes(s.id);
              return (
                <button key={s.id} className="gt" style={{ aspectRatio: "9/14", background: s.type === "text" ? s.bg || GRADIENTS[0] : undefined, outline: on ? "3px solid var(--lime)" : "none", outlineOffset: -3 }} onClick={() => setSel(on ? sel.filter((x) => x !== s.id) : [...sel, s.id])}>
                  {s.type === "image" && /* eslint-disable-next-line @next/next/no-img-element */ <img src={s.url} alt="" loading="lazy" />}
                  {s.type === "video" && <video src={s.url + "#t=0.5"} muted preload="metadata" />}
                  {s.type === "text" && <span style={{ fontSize: 11, padding: 6, display: "block", fontWeight: 700 }}>{s.text.slice(0, 40)}</span>}
                  <span style={{ position: "absolute", left: 4, bottom: 4, fontSize: 10, textShadow: "0 1px 3px #000" }}>{timeAgo(s.createdAt)}</span>
                  {on && <span className="addb" style={{ right: 4, top: 4, bottom: "auto", width: 18, height: 18, fontSize: 11 }}>✓</span>}
                </button>
              );
            })}
          </div>
        )}
        <label className="f" style={{ marginTop: 14 }}>
          Highlight ka naam
          <input className="inp" value={title} maxLength={20} placeholder="e.g. Trips ✈️" onChange={(e) => setTitle(e.target.value)} />
        </label>
        <button className="btn lime" style={{ width: "100%", padding: 11 }} disabled={!sel.length} onClick={save}>
          Banao ({sel.length})
        </button>
      </div>
    </Modal>
  );
}

export default function ProfilePage() {
  const { username } = useParams<{ username: string }>();
  const un = decodeURIComponent(username);
  const app = useApp();
  const router = useRouter();
  const [data, setData] = useState<{ user: Profile; canView: boolean; isMe: boolean; highlights: HL[] } | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState("posts");
  const [menu, setMenu] = useState(false);
  const [maker, setMaker] = useState(false);

  const load = useCallback(() => {
    api(`/users/${encodeURIComponent(un)}`)
      .then((d) => {
        setData(d);
        setErr("");
      })
      .catch((e) => setErr(e.message));
  }, [un]);
  useEffect(() => {
    setData(null);
    setTab("posts");
    load();
  }, [load]);
  useEvent("gs:posted", load);
  useEvent("gs:stories", load);
  useEffect(() => {
    if (data?.isMe && new URLSearchParams(location.search).get("hl")) setMaker(true);
  }, [data?.isMe]);

  const u = data?.user;
  const isMe = !!data?.isMe;
  const path = !u || !data.canView ? null : tab === "saved" ? "/saved" : `/users/${encodeURIComponent(u.username)}/posts?kind=${tab === "clips" ? "reel" : tab === "tagged" ? "tagged" : "all"}`;
  const { items, loading, sentinel, hasMore } = useInfinite<PostDTO>(path);

  const openStory = async () => {
    if (!u || !u.hasStory) return;
    const d = await api<{ groups: StoryGroup[] }>(`/stories/user/${encodeURIComponent(u.username)}`).catch(() => null);
    if (d?.groups.length) app.openStories(d.groups, 0);
  };
  const openHL = async (h: HL) => {
    const d = await api<{ groups: StoryGroup[] }>(`/highlights/${h.id}`).catch(() => null);
    if (d?.groups.length) app.openStories(d.groups, 0);
  };
  const delHL = async (h: HL) => {
    if (!confirm(`"${h.title}" highlight hata dein?`)) return;
    await api(`/highlights/${h.id}`, { method: "DELETE" });
    load();
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${location.origin}/${un}`);
      app.toast("Profile link copy ho gaya 🔗");
    } catch {
      app.toast("Copy nahi hua");
    }
  };

  if (err)
    return (
      <div className="lite" style={{ maxWidth: 560, margin: "40px auto" }}>
        <Empty em="🫥" title="Ye account mila nahi" sub={err} />
      </div>
    );
  if (!u || !data) return <div style={{ maxWidth: 820, margin: "0 auto" }}><div className="lite prof"><div className="prof-h"><div className="skel" style={{ width: 110, height: 110, borderRadius: "50%" }} /><div style={{ flex: 1 }}><div className="skel" style={{ width: 180, height: 20 }} /><div className="skel" style={{ width: 260, height: 14, marginTop: 14 }} /><div className="skel" style={{ width: 220, height: 14, marginTop: 10 }} /></div></div></div></div>;

  const tabs = [
    ["posts", "Posts", "grid"],
    ["clips", "Clips", "clips"],
    ...(isMe ? [["saved", "Saved", "bookmark"]] : []),
    ["tagged", "Tagged", "at"],
  ];

  return (
    <div style={{ maxWidth: 820, margin: "0 auto" }}>
      <div className="lite prof rise">
        <div className="prof-h">
          <button onClick={openStory} aria-label="Vibe dekho" disabled={!u.hasStory} style={{ cursor: u.hasStory ? "pointer" : "default" }}>
            <Avatar u={u} size={u.hasStory ? 118 : 108} ring={u.hasStory && data.canView ? (u.storyUnseen ? "new" : "seen") : undefined} />
          </button>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="row" style={{ flexWrap: "wrap", gap: 10 }}>
              <h1 style={{ fontSize: 22 }}>{u.username}<VB show={u.verified} /></h1>
              {u.isPrivate && <Icon n="lock" size={16} />}
            </div>
            <div className="stats">
              <div><b>{compact(u.postCount)}</b><span>posts</span></div>
              <button disabled={!data.canView} onClick={() => app.openUsers("Followers", `/users/${u.username}/followers`)}><b>{compact(u.followers)}</b><span>followers</span></button>
              <button disabled={!data.canView} onClick={() => app.openUsers("Following", `/users/${u.username}/following`)}><b>{compact(u.following)}</b><span>following</span></button>
            </div>
            <div className="row" style={{ flexWrap: "wrap" }}>
              {isMe ? (
                <>
                  <button className="btn lime" onClick={() => router.push("/settings")}>Profile edit karo</button>
                  <button className="btn" onClick={copy}>Profile share</button>
                  <button className="btn" onClick={() => app.openCreate("vibe")}>＋ Vibe</button>
                </>
              ) : (
                <>
                  {!u.blocked && <FollowBtn big username={u.username} rel={u.rel} onChange={(r) => { setData({ ...data, canView: !u.isPrivate || r === "accepted", user: { ...u, rel: r } }); load(); }} />}
                  {!u.blocked && <button className="btn" onClick={() => router.push(`/messages?u=${u.username}`)}>Message</button>}
                  {u.blocked && <button className="btn red" onClick={async () => { await api(`/users/${u.username}/block`, { body: { on: false } }); app.toast("Unblock ho gaya"); load(); }}>Unblock karo</button>}
                  <button className="btn" aria-label="Aur options" onClick={() => setMenu(true)}><Icon n="more" size={16} /></button>
                </>
              )}
            </div>
          </div>
        </div>
        <div style={{ marginTop: 16 }}>
          <b>{u.name}</b>
          {u.followsMe && !isMe && <span className="chip" style={{ marginLeft: 8 }}>Tumhe follow karta hai</span>}
          {u.bio && <p className="bio"><Rich text={u.bio} /></p>}
          {u.website && <a className="link" style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 4 }} href={/^https?:/.test(u.website) ? u.website : "https://" + u.website} target="_blank" rel="noopener noreferrer"><Icon n="link" size={13} /> {u.website}</a>}
        </div>
        {data.canView && (data.highlights.length > 0 || isMe) && (
          <div className="hls">
            {data.highlights.map((h) => (
              <div key={h.id} className="sti" style={{ position: "relative" }}>
                <button onClick={() => openHL(h)} aria-label={h.title}>
                  <span className="avr" style={{ ["--s" as string]: "64px" }}>
                    <span className="av" style={{ ["--s" as string]: "60px", background: h.coverUrl ? `center/cover url(${h.coverUrl})` : h.bg || GRADIENTS[0], border: "2.5px solid #0c1015", boxSizing: "content-box" }} />
                  </span>
                </button>
                <span>{h.title}</span>
                {isMe && <button className="xbtn" aria-label="Highlight hatao" style={{ position: "absolute", top: -4, right: 2, width: 20, height: 20 }} onClick={() => delHL(h)}><Icon n="close" size={10} /></button>}
              </div>
            ))}
            {isMe && (
              <button className="sti" onClick={() => setMaker(true)} aria-label="Naya highlight">
                <span className="avr"><span className="av" style={{ ["--s" as string]: "60px", background: "rgba(255,255,255,.07)", color: "var(--lime)", fontSize: 26, border: "2.5px solid #0c1015", boxSizing: "content-box" }}>＋</span></span>
                <span>Naya</span>
              </button>
            )}
          </div>
        )}
      </div>

      {data.canView ? (
        <>
          <div style={{ display: "flex", justifyContent: "center", margin: "14px 0" }}>
            <Liquid activeKey={tab} className="seg" label="Profile tabs">
              {tabs.map(([k, l, ic]) => (
                <button key={k} data-k={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
                  <Icon n={ic} />
                  {l}
                </button>
              ))}
            </Liquid>
          </div>
          {loading ? (
            <Spinner />
          ) : items.length === 0 ? (
            <div className="lite">
              <Empty
                em={tab === "saved" ? "📌" : tab === "clips" ? "🎬" : tab === "tagged" ? "🏷️" : "📷"}
                title={tab === "saved" ? "Kuch save nahi kiya abhi" : tab === "tagged" ? "Kisi ne tag nahi kiya" : isMe ? "Pehla post daalo!" : "Abhi koi post nahi"}
                sub={tab === "saved" ? "Post pe bookmark dabao, yahan aa jayega" : undefined}
              >
                {isMe && tab !== "saved" && tab !== "tagged" && <button className="btn lime" style={{ marginTop: 12 }} onClick={() => app.openCreate(tab === "clips" ? "clip" : "post")}>Kuch daalo</button>}
              </Empty>
            </div>
          ) : (
            <PostGrid items={items} />
          )}
          {hasMore && <div ref={sentinel}><Spinner /></div>}
        </>
      ) : (
        <div className="lite rise" style={{ marginTop: 14 }}>
          <Empty em={u.blocked ? "🚫" : "🔒"} title={u.blocked ? "Tumne isse block kiya hai" : "Ye account private hai"} sub={u.blocked ? "Unblock karoge to posts dikhenge" : "Follow request bhejo, accept hote hi posts dikhenge"} />
        </div>
      )}

      {menu && (
        <Menu
          onClose={() => setMenu(false)}
          items={[
            { label: "Profile link copy karo", run: copy },
            { label: "Report karo", red: true, run: async () => { await api(`/users/${u.username}/report`, { body: { reason: "profile" } }).catch(() => {}); app.toast("Report ho gaya 🙏"); } },
            { label: u.blocked ? "Unblock karo" : "Block karo", red: true, run: async () => { if (!u.blocked && !confirm(`@${u.username} ko block karein?`)) return; await api(`/users/${u.username}/block`, { body: { on: !u.blocked } }); app.toast(u.blocked ? "Unblock ho gaya" : "Block ho gaya"); load(); } },
          ]}
        />
      )}
      {maker && <HighlightMaker onClose={() => setMaker(false)} onDone={load} />}
    </div>
  );
}
