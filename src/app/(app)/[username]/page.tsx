"use client";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, compact, GRADIENTS, timeAgo } from "@/lib/client";
import { useBackLayer } from "@/lib/backStack";
import { useEvent, useInfinite } from "@/lib/hooks";
import type { PostDTO, Rel, StoryGroup } from "@/lib/types";
import { useApp } from "@/components/app";
import { PostGrid } from "@/components/Grid";
import { Liquid } from "@/components/Liquid";
import ProfileMenu from "@/components/ProfileMenu";
import { actionWave, Avatar, ConfirmDialog, dispatchFollow, Empty, Icon, Menu, Modal, Rich, Spinner, VB } from "@/components/ui";

type Profile = {
  id: number;
  username: string;
  name: string;
  bio: string;
  website: string;
  avatarUrl: string | null;
  bannerUrl: string | null;
  isPrivate: boolean;
  isCloseFriend: boolean;
  verified: boolean;
  postCount: number;
  followers: number;
  following: number;
  rel: Rel;
  followsMe: boolean;
  blocked: boolean;
  isMuted: boolean;
  isFavorite: boolean;
  alertOn: boolean;
  hasStory: boolean;
  storyUnseen: boolean;
};
type FollowedBy = { username: string; name: string; avatarUrl: string | null };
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
      toast("Highlight created");
      onDone();
      onClose();
    } catch (e) {
      toast((e as Error).message);
    }
  };
  return (
    <Modal onClose={onClose} title="New highlight" width={520}>
      <div className="mb">
        <p className="sub" style={{ marginBottom: 10 }}>Choose past stories to keep on your profile</p>
        {!items ? <Spinner /> : items.length === 0 ? <p className="sub" style={{ textAlign: "center", padding: 24 }}>No stories yet — share your first story!</p> : (
          <div className="grid3" style={{ gridTemplateColumns: "repeat(4,1fr)" }}>
            {items.map((s) => {
              const on = sel.includes(s.id);
              return (
                <button key={s.id} className="gt" style={{ aspectRatio: "9/14", background: s.type === "text" ? s.bg || GRADIENTS[0] : undefined, outline: on ? "3px solid var(--lime)" : "none", outlineOffset: -3 }} onClick={() => setSel(on ? sel.filter((x) => x !== s.id) : [...sel, s.id])}>
                  {s.type === "image" && /* eslint-disable-next-line @next/next/no-img-element */ <img src={s.url} alt="" loading="lazy" />}
                  {s.type === "video" && <video src={s.url + "#t=0.5"} muted preload="metadata" />}
                  {s.type === "text" && <span style={{ fontSize: 11, padding: 6, display: "block", fontWeight: 700 }}>{s.text.slice(0, 40)}</span>}
                  <span style={{ position: "absolute", left: 4, bottom: 4, fontSize: 10, textShadow: "0 1px 3px #000" }}>{timeAgo(s.createdAt)}</span>
                  {on && <span className="addb" style={{ right: 4, top: 4, bottom: "auto", width: 18, height: 18, fontSize: 11 }}><Icon n="check" size={12} /></span>}
                </button>
              );
            })}
          </div>
        )}
        <label className="f" style={{ marginTop: 14 }}>
          Highlight title
          <input className="inp" value={title} maxLength={20} placeholder="e.g. Trips" onChange={(e) => setTitle(e.target.value)} />
        </label>
        <button className="btn lime" style={{ width: "100%", padding: 11 }} disabled={!sel.length} onClick={save}>
          Create ({sel.length})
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
  const searchParams = useSearchParams();
  const [data, setData] = useState<{ user: Profile; canView: boolean; isMe: boolean; highlights: HL[]; followedBy: FollowedBy[] } | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState("posts");
  // A profile tab (Clips / Saved / Tagged) adds a history entry; Back returns to Posts.
  useBackLayer(tab !== "posts", () => setTab("posts"));
  const profileTouch = useRef<{ x: number; y: number; dx: number; horizontal: boolean | null; width: number } | null>(null);
  const [menu, setMenu] = useState(false);
  const [maker, setMaker] = useState(false);
  const [confirmAction, setConfirmAction] = useState<"block" | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [followingMenu, setFollowingMenu] = useState(false);
  const openedStoryParam = useRef<string | null>(null);

  const load = useCallback(() => {
    api(`/users/${encodeURIComponent(un)}`)
      .then((d) => {
        setData(d);
        setErr("");
      })
      .catch((e) => setErr(e.message));
  }, [un]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setData(null);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTab("posts");
    load();
  }, [load]);
  useEvent("gs:posted", load);
  useEvent("gs:stories", load);
  useEvent("gs:refresh", load);
  useEvent("gs:views", load);
  useEffect(() => {
    // Open the highlight creator when returning from the story "Add to highlights" action.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (data?.isMe && new URLSearchParams(location.search).get("hl")) setMaker(true);
  }, [data?.isMe]);

  useEffect(() => {
    const storyId = Number(searchParams.get("story"));
    const highlightId = Number(searchParams.get("highlight"));
    const key = highlightId ? `highlight:${highlightId}:${storyId || 0}` : storyId ? `story:${storyId}` : "";
    if (!data?.user || !key || openedStoryParam.current === key) return;
    openedStoryParam.current = key;
    let cancelled = false;

    const open = async () => {
      if (highlightId) {
        const result = await api<{ groups: StoryGroup[] }>(`/highlights/${highlightId}`);
        if (cancelled) return;
        const groupIndex = result.groups.findIndex((group) => group.user.id === data.user.id);
        const group = result.groups[groupIndex];
        const storyIndex = group?.stories.findIndex((story) => story.id === storyId) ?? -1;
        if (groupIndex >= 0) app.openStories(result.groups, groupIndex, highlightId, storyIndex >= 0 ? storyId : undefined);
        else app.toast("This highlight is no longer available");
        return;
      }

      const result = await api<{ groups: StoryGroup[] }>(`/stories/user/${encodeURIComponent(data.user.username)}`);
      if (cancelled) return;
      const groupIndex = result.groups.findIndex((group) =>
        group.user.id === data.user.id && group.stories.some((story) => story.id === storyId),
      );
      if (groupIndex >= 0) app.openStories(result.groups, groupIndex, undefined, storyId);
      else app.toast("This story is no longer available");
    };

    open().catch(() => {
      if (!cancelled) app.toast(highlightId ? "Couldn't open this highlight" : "Couldn't open this story");
    });
    return () => { cancelled = true; };
  }, [data?.user.id, data?.user.username, app, searchParams]);

  const u = data?.user;
  const isMe = !!data?.isMe;
  const path = !u || !data.canView
    ? null
    : tab === "saved"
      ? "/saved"
      : tab === "reposts"
        ? `/users/${encodeURIComponent(u.username)}/reposts`
        : `/users/${encodeURIComponent(u.username)}/posts?kind=${tab === "clips" ? "reel" : tab === "tagged" ? "tagged" : "all"}`;
  const { items, loading, sentinel, hasMore } = useInfinite<PostDTO>(path);

  const openStory = async () => {
    if (!u || !u.hasStory) return;
    const d = await api<{ groups: StoryGroup[] }>(`/stories/user/${encodeURIComponent(u.username)}`).catch(() => null);
    if (d?.groups.length) app.openStories(d.groups, 0);
  };
  const openHL = async (h: HL) => {
    const d = await api<{ groups: StoryGroup[] }>(`/highlights/${h.id}`).catch(() => null);
    if (d?.groups.length) app.openStories(d.groups, 0, h.id);
  };
  const runConfirmation = async () => {
    if (!confirmAction || confirmBusy) return;
    setConfirmBusy(true);
    try {
      await api(`/users/${u!.username}/block`, { body: { on: true } });
      app.toast(`@${u!.username} blocked`);
      setConfirmAction(null);
      load();
    } catch (e) {
      app.toast((e as Error).message);
    } finally {
      setConfirmBusy(false);
    }
  };

  const updateFollow = (on: boolean, button?: HTMLElement | null) => {
    if (!u) return;
    const target = u;
    const prevRel = target.rel;
    const prevUser = { ...target };
    const nextRel: Rel = on ? (target.isPrivate ? "pending" : "accepted") : "none";
    if (on && prevRel === "none") actionWave(button);
    const delta = (nextRel === "accepted" ? 1 : 0) - (prevRel === "accepted" ? 1 : 0);
    // Optimistic: the button and follower count change on the tap, before the server answers.
    setData((current) =>
      current
        ? {
            ...current,
            canView: !current.user.isPrivate || current.isMe || nextRel === "accepted",
            user: {
              ...current.user,
              rel: nextRel,
              followers: Math.max(0, current.user.followers + delta),
              isCloseFriend: nextRel === "accepted" ? current.user.isCloseFriend : false,
            },
          }
        : current,
    );
    dispatchFollow(target.username, nextRel, prevRel);
    if (!on) {
      setFollowingMenu(false);
      setTab("posts");
    }
    api<{ rel: Rel }>(`/users/${encodeURIComponent(target.username)}/follow`, { body: { on } })
      .then((d) => {
        if (d.rel !== nextRel) {
          const fix = (d.rel === "accepted" ? 1 : 0) - (nextRel === "accepted" ? 1 : 0);
          setData((current) =>
            current
              ? {
                  ...current,
                  canView: !current.user.isPrivate || current.isMe || d.rel === "accepted",
                  user: { ...current.user, rel: d.rel, followers: Math.max(0, current.user.followers + fix) },
                }
              : current,
          );
          dispatchFollow(target.username, d.rel, nextRel);
        }
        if (d.rel === "pending") app.toast("Follow request sent");
      })
      .catch((e) => {
        setData((current) =>
          current
            ? {
                ...current,
                canView: !current.user.isPrivate || current.isMe || prevRel === "accepted",
                user: { ...current.user, ...prevUser, rel: prevRel },
              }
            : current,
        );
        dispatchFollow(target.username, prevRel, nextRel);
        app.toast((e as Error).message);
      });
  };

  useEffect(() => {
    const username = u?.username.toLowerCase();
    if (!username) return;
    const onFollow = (event: Event) => {
      const detail = (event as CustomEvent<{ username: string; rel: Rel; prev: Rel }>).detail;
      if (!detail || detail.username !== username) return;
      setData((current) => {
        if (!current || current.user.rel === detail.rel) return current;
        const delta = (detail.rel === "accepted" ? 1 : 0) - (detail.prev === "accepted" ? 1 : 0);
        return {
          ...current,
          canView: !current.user.isPrivate || current.isMe || detail.rel === "accepted",
          user: {
            ...current.user,
            rel: detail.rel,
            followers: Math.max(0, current.user.followers + delta),
            isCloseFriend: detail.rel === "accepted" ? current.user.isCloseFriend : false,
          },
        };
      });
    };
    window.addEventListener("gs:follow", onFollow);
    return () => window.removeEventListener("gs:follow", onFollow);
  }, [u?.username]);

  const toggleCloseFriend = () => {
    if (!u) return;
    const on = !u.isCloseFriend;
    setData((current) => (current ? { ...current, user: { ...current.user, isCloseFriend: on } } : current));
    app.toast(on ? "Added to Close Friends" : "Removed from Close Friends");
    api<{ isCloseFriend: boolean }>(`/users/${encodeURIComponent(u.username)}/close-friends`, { body: { on } })
      .then((d) => {
        if (d.isCloseFriend !== on) setData((current) => (current ? { ...current, user: { ...current.user, isCloseFriend: d.isCloseFriend } } : current));
      })
      .catch((e) => {
        setData((current) => (current ? { ...current, user: { ...current.user, isCloseFriend: on } } : current));
        app.toast((e as Error).message);
      });
  };

  const toggleMute = () => {
    if (!u) return;
    const on = !u.isMuted;
    setData((current) => (current ? { ...current, user: { ...current.user, isMuted: on } } : current));
    app.toast(on ? `@${u.username} muted` : `@${u.username} unmuted`);
    api<{ muted: boolean }>(`/users/${encodeURIComponent(u.username)}/mute`, { body: { on } })
      .then((d) => {
        if (d.muted !== on) setData((current) => (current ? { ...current, user: { ...current.user, isMuted: d.muted } } : current));
      })
      .catch((e) => {
        setData((current) => (current ? { ...current, user: { ...current.user, isMuted: !on } } : current));
        app.toast((e as Error).message);
      });
  };

  const toggleFavorite = () => {
    if (!u) return;
    const on = !u.isFavorite;
    setData((current) => (current ? { ...current, user: { ...current.user, isFavorite: on } } : current));
    app.toast(on ? `@${u.username} added to Favorites` : `@${u.username} removed from Favorites`);
    api<{ favorite: boolean }>(`/users/${encodeURIComponent(u.username)}/favorite`, { body: { on } })
      .then((d) => {
        if (d.favorite !== on) setData((current) => (current ? { ...current, user: { ...current.user, isFavorite: d.favorite } } : current));
      })
      .catch((e) => {
        setData((current) => (current ? { ...current, user: { ...current.user, isFavorite: !on } } : current));
        app.toast((e as Error).message);
      });
  };

  const toggleAlert = () => {
    if (!u) return;
    const on = !u.alertOn;
    setData((current) => (current ? { ...current, user: { ...current.user, alertOn: on } } : current));
    app.toast(on ? `Post notifications on for @${u.username}` : `Post notifications off for @${u.username}`);
    api<{ alertOn: boolean }>(`/users/${encodeURIComponent(u.username)}/alert`, { body: { on } })
      .then((d) => {
        if (d.alertOn !== on) setData((current) => (current ? { ...current, user: { ...current.user, alertOn: d.alertOn } } : current));
      })
      .catch((e) => {
        setData((current) => (current ? { ...current, user: { ...current.user, alertOn: !on } } : current));
        app.toast((e as Error).message);
      });
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${location.origin}/${un}`);
      app.toast("Profile link copied");
    } catch {
      app.toast("Could not copy the link");
    }
  };

  if (err)
    return (
      <div className="lite" style={{ maxWidth: 560, margin: "40px auto" }}>
        <Empty icon="user" title="Account not found" sub={err} />
      </div>
    );
  if (!u || !data) return (
    <div className="profile-shell profile-loading">
      <div className="profile-card lite">
        <div className="profile-topbar"><div className="skel profile-load-icon" /><div className="skel profile-load-title" /><div className="skel profile-load-icon" /></div>
        <div className="skel profile-load-cover" />
        <div className="profile-load-identity"><div className="skel profile-load-avatar" /><div className="skel profile-load-name" /></div>
        <div className="profile-load-stats">{[0,1,2].map((x)=><div key={x}><div className="skel profile-load-stat"/><div className="skel profile-load-line"/></div>)}</div>
        <div className="skel profile-load-bio" />
        <div className="profile-load-actions"><div className="skel"/><div className="skel"/></div>
        <div className="profile-load-highlights">{[0,1,2].map((x)=><div key={x} className="skel"/>)}</div>
      </div>
      <div className="profile-load-tabs skel" />
      <div className="profile-load-grid">{[0,1,2,3,4,5].map((x)=><div key={x} className="skel"/>)}</div>
    </div>
  );

  const tabs = [
    ["posts", "Posts", "grid"],
    ["clips", "Clips", "clips"],
    ["reposts", "Reposts", "repost"],
    ...(isMe ? [["saved", "Saved", "bookmark"]] : []),
    ["tagged", "Tagged", "at"],
  ] as [string, string, string][];


  const switchTab = (next: string) => setTab((current) => current === next ? current : next);
  const onProfileTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    if (event.touches.length !== 1) return;
    const touch = event.touches[0];
    profileTouch.current = { x: touch.clientX, y: touch.clientY, dx: 0, horizontal: null, width: window.innerWidth };
  };
  const onProfileTouchMove = (event: React.TouchEvent<HTMLDivElement>) => {
    const start = profileTouch.current;
    if (!start || event.touches.length !== 1) return;
    const touch = event.touches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (start.horizontal === null) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      start.horizontal = Math.abs(dx) > Math.abs(dy) * 1.15;
    }
    if (start.horizontal) start.dx = dx;
  };
  const onProfileTouchEnd = () => {
    const start = profileTouch.current;
    profileTouch.current = null;
    if (!start?.horizontal || Math.abs(start.dx) < 55) return;
    const available = tabs.map(([key]) => key);
    const current = available.indexOf(tab);
    const direction = start.dx < 0 ? 1 : -1;
    const target = current + direction;
    if (current >= 0 && target >= 0 && target < available.length) setTab(available[target]);
  };

  return (
    <div className="profile-shell">
      <div className="profile-card lite rise">
        <div
          className="profile-card-backdrop"
          aria-hidden="true"
          style={(u.bannerUrl || u.avatarUrl) ? { backgroundImage: 'url("' + (u.bannerUrl || u.avatarUrl) + '")' } : undefined}
        />
        <div className="profile-topbar" aria-label="Profile actions">
          {isMe ? (
            <button className="ib lime" aria-label="Create post" onClick={() => app.openCreate("post")}><Icon n="plus" /></button>
          ) : (
            <button className="ib" aria-label="Back" onClick={() => router.back()}><Icon n="back" /></button>
          )}
          <span aria-hidden="true" />
          <div className="profile-topbar-right">
            {!isMe && (
              <button
                className={"ib" + (u.alertOn ? " alert-on" : "")}
                aria-label={u.alertOn ? "Post notifications are on" : "Turn on post notifications"}
                aria-pressed={u.alertOn}
                onClick={toggleAlert}
              >
                <Icon n="bell" />
              </button>
            )}
            {isMe ? (
              <ProfileMenu />
            ) : (
              <button className="ib" aria-label="Profile menu" onClick={() => setMenu(true)}><Icon n="menu" /></button>
            )}
          </div>
        </div>

        <div className="profile-cover" style={u.bannerUrl ? { backgroundImage: `linear-gradient(180deg,rgba(5,7,10,.02),rgba(5,7,10,.32)),url("${u.bannerUrl}")` } : undefined}>
          {!u.bannerUrl && <div className="profile-cover-art" />}
        </div>

        <div className="profile-identity">
          <button className={"profile-avatar" + (u.hasStory && data.canView ? (u.storyUnseen ? " has-unseen-story" : " has-seen-story") : "")} onClick={openStory} aria-label="View story" disabled={!u.hasStory}>
            <Avatar u={u} size={104} ring={u.hasStory && data.canView ? (u.storyUnseen ? "new" : "seen") : undefined} />
          </button>
          <div className="profile-name">
            <h2>{u.name}<VB show={u.verified} /></h2>
            <p>@{u.username}</p>
            {u.followsMe && !isMe && <span className="chip">Follows you</span>}
          </div>
        </div>

        <div className="profile-stats">
          <div><b>{compact(u.postCount)}</b><span>Posts</span></div>
          <button disabled={!data.canView} onClick={() => app.openUsers("Followers", `/users/${u.username}/followers`)}><b>{compact(u.followers)}</b><span>Followers</span></button>
          <button disabled={!data.canView} onClick={() => app.openUsers("Following", `/users/${u.username}/following`)}><b>{compact(u.following)}</b><span>Following</span></button>
        </div>

        {(u.bio || u.website) && (
          <div className="profile-bio">
            {u.bio && <p className="bio"><Rich text={u.bio} /></p>}
            {u.website && <a className="link" href={/^https?:/.test(u.website) ? u.website : "https://" + u.website} target="_blank" rel="noopener noreferrer"><Icon n="link" size={13} /> {u.website}</a>}
          </div>
        )}

        {/* Instagram: "Followed by X and Y" — accounts you already follow that follow this profile */}
        {!isMe && data.followedBy.length > 0 && (
          <div className="profile-followed-by">
            <span className="pfb-avatars" aria-hidden="true">
              {data.followedBy.map((f) => (
                <Link key={f.username} href={`/${f.username}`} tabIndex={-1}>
                  <Avatar u={f} size={22} />
                </Link>
              ))}
            </span>
            <span>
              Followed by{" "}
              {data.followedBy.map((f, i) => (
                <span key={f.username}>
                  {i > 0 ? (i === data.followedBy.length - 1 ? " and " : ", ") : ""}
                  <Link href={`/${f.username}`}>{f.username}</Link>
                </span>
              ))}
            </span>
          </div>
        )}

        <div className="profile-actions">
          {isMe ? (
            <>
              <button className="btn profile-secondary" onClick={() => router.push("/settings")}>Edit profile</button>
              <button className="btn profile-secondary" onClick={copy}>Share profile</button>
            </>
          ) : (
            <>
              {u.blocked ? (
                <button className="btn red" onClick={async () => {
                  try { await api(`/users/${u.username}/block`, { body: { on: false } }); app.toast("Account unblocked"); load(); }
                  catch (e) { app.toast((e as Error).message); }
                }}>Unblock</button>
              ) : u.rel === "accepted" ? (
                <button className="btn profile-following" onClick={() => setFollowingMenu(true)}>
                  Following <Icon n="chevron-down" size={14} />
                </button>
              ) : (
                <button className="btn lime" onClick={(event) => updateFollow(u.rel !== "pending", event.currentTarget)}>
                  {u.rel === "pending" ? "Requested" : "Follow"}
                </button>
              )}
              {!u.blocked && <button className="btn" onClick={() => router.push(`/messages?u=${encodeURIComponent(u.username)}`)}><Icon n="chat" size={14} /> Message</button>}
            </>
          )}
        </div>

        {data.canView && (data.highlights.length > 0 || isMe) && (
          <div className="profile-highlights">
            <div className="profile-highlights-track">
              {data.highlights.map((h) => (
                <button key={h.id} className="profile-highlight" onClick={() => openHL(h)} aria-label={h.title}>
                  <span className="profile-highlight-cover">
                    <span
                      className="profile-highlight-image"
                      style={h.coverUrl
                        ? { backgroundImage: `url("${h.coverUrl}")` }
                        : { background: h.bg || GRADIENTS[0] }}
                    />
                  </span>
                  <span className="profile-highlight-title">{h.title}</span>
                </button>
              ))}
              {isMe && (
                <button className="profile-highlight" onClick={() => setMaker(true)} aria-label="Create highlight">
                  <span className="profile-highlight-cover profile-highlight-new"><span className="profile-highlight-image"><Icon n="plus" size={23} /></span></span>
                  <span className="profile-highlight-title">New</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {data.canView ? (
        <div
          className="profile-tab-swipe"
          data-profile-tabs-swipe
          onTouchStart={onProfileTouchStart}
          onTouchMove={onProfileTouchMove}
          onTouchEnd={onProfileTouchEnd}
          onTouchCancel={onProfileTouchEnd}
        >
          <div className="profile-tabs-wrap">
            <Liquid activeKey={tab} className="seg profile-tabs" label="Profile tabs">
              {tabs.map(([k, l, ic]) => (
                <button key={k} data-k={k} className={tab === k ? "on" : ""} onClick={() => switchTab(k)}>
                  <Icon n={ic} />
                  {l}
                </button>
              ))}
            </Liquid>
          </div>
          <div className="profile-tab-content" key={tab}>
            {loading ? (
              <Spinner />
            ) : items.length === 0 ? (
              <div className="lite">
                <Empty
                  icon={tab === "saved" ? "bookmark" : tab === "clips" ? "play" : tab === "reposts" ? "repost" : tab === "tagged" ? "tag" : "image"}
                  title={tab === "saved" ? "Nothing saved yet" : tab === "reposts" ? "No reposts yet" : tab === "tagged" ? "No tagged posts yet" : isMe ? "Share your first post!" : "No posts yet"}
                  sub={tab === "saved" ? "Posts you save will appear here" : tab === "reposts" ? "Posts you repost will appear here" : undefined}
                >
                  {isMe && tab !== "saved" && tab !== "tagged" && tab !== "reposts" && <button className="btn lime" style={{ marginTop: 12 }} onClick={() => app.openCreate(tab === "clips" ? "clip" : "post")}>Create a post</button>}
                </Empty>
              </div>
            ) : (
              <PostGrid items={items} showViews={tab === "clips"} />
            )}
            {hasMore && <div ref={sentinel}><Spinner /></div>}
          </div>
        </div>
      ) : (
        <div className="lite rise" style={{ marginTop: 14 }}>
          <Empty icon={u.blocked ? "block" : "lock"} title={u.blocked ? "You blocked this account" : "This account is private"} sub={u.blocked ? "Unblock this account to see its posts" : "Send a follow request. Posts will appear here after it is accepted."} />
        </div>
      )}

      {menu && !isMe && (
        <Menu
          onClose={() => setMenu(false)}
          items={[
            { label: "Copy profile link", run: copy },
            { label: "Report account", red: true, run: async () => { await api(`/users/${u.username}/report`, { body: { reason: "profile" } }).catch(() => {}); app.toast("Report submitted"); } },
            { label: u.blocked ? "Unblock" : "Block account", red: true, run: async () => {
              if (!u.blocked) { setConfirmAction("block"); return; }
              await api(`/users/${u.username}/block`, { body: { on: false } });
              app.toast("Account unblocked");
              load();
            } },
          ]}
        />
      )}
      {confirmAction && (
        <ConfirmDialog
          title="Block this account?"
          message={`Block @${u.username}? They will no longer be able to interact with your account.`}
          confirmLabel="Block account"
          danger
          busy={confirmBusy}
          onClose={() => !confirmBusy && setConfirmAction(null)}
          onConfirm={() => void runConfirmation()}
        />
      )}
      {followingMenu && !isMe && u.rel === "accepted" && (
        <Modal onClose={() => setFollowingMenu(false)} title={`Following @${u.username}`} width={420}>
          <div className="mb profile-follow-menu">
            <button className="profile-close-friend" onClick={toggleCloseFriend}>
              <span className="profile-close-friend-icon"><Icon n="heart" size={18} /></span>
              <span className="profile-close-friend-copy">
                <b>Close Friends</b>
                <small>Keep this account in your Close Friends list.</small>
              </span>
              <span className={`profile-close-friend-state${u.isCloseFriend ? " on" : ""}`}>
                {u.isCloseFriend ? "Added" : "Add"}
              </span>
            </button>
            <button className="profile-close-friend" onClick={toggleFavorite}>
              <span className="profile-close-friend-icon"><Icon n="star" size={18} /></span>
              <span className="profile-close-friend-copy">
                <b>Favorites</b>
                <small>See their posts first in your Favorites feed.</small>
              </span>
              <span className={`profile-close-friend-state${u.isFavorite ? " on" : ""}`}>
                {u.isFavorite ? "Added" : "Add"}
              </span>
            </button>
            <button className="profile-close-friend" onClick={toggleMute}>
              <span className="profile-close-friend-icon"><Icon n="mute" size={18} /></span>
              <span className="profile-close-friend-copy">
                <b>Mute</b>
                <small>Hide their posts and story without unfollowing.</small>
              </span>
              <span className={`profile-close-friend-state${u.isMuted ? " on" : ""}`}>
                {u.isMuted ? "Muted" : "Mute"}
              </span>
            </button>
            <button className="btn red profile-unfollow" onClick={(event) => updateFollow(false, event.currentTarget)}>
              Unfollow @{u.username}
            </button>
          </div>
        </Modal>
      )}
      {maker && <HighlightMaker onClose={() => setMaker(false)} onDone={load} />}
    </div>
  );
}
