"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "@/lib/client";
import type { Counts, MeDTO, StoryGroup } from "@/lib/types";
import { AppCtx, type App } from "./app";
import { Liquid } from "./Liquid";
import Search from "./Search";
import { Avatar, Icon } from "./ui";
import { ShareSheet, UsersModal } from "./Sheets";
import PostModal from "./PostModal";
import CreateModal from "./CreateModal";
import StoryViewer from "./StoryViewer";
import CallNotifier from "./CallNotifier";
import SettingsHub from "./SettingsHub";
import { GlassToaster, toast as glassToast } from "./liquid-glass/glass-toast";

export default function Shell({ initialMe, initialCounts, children }: { initialMe: MeDTO; initialCounts: Counts; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const navSwipeStart = useRef<{ x: number; y: number; target: EventTarget | null } | null>(null);
  const [me, setMe] = useState<MeDTO>(initialMe);
  const [counts, setCounts] = useState<Counts>(initialCounts);
  const [chatSearch, setChatSearch] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [muted, setMuted] = useState(true);
  const [hub, setHub] = useState<null | { screen: string }>(null);
  const [postId, setPostId] = useState<number | null>(null);
  const [postMode, setPostMode] = useState<"comments" | "post">("comments");
  const [create, setCreate] = useState<null | { tab: "post" | "vibe" | "clip" }>(null);
  const [stories, setStories] = useState<null | { groups: StoryGroup[]; start: number; highlightId?: number; storyId?: number }>(null);
  const [users, setUsers] = useState<null | { title: string; url: string }>(null);
  const [sharing, setSharing] = useState<number | null>(null);

  // Every overlay keeps its own browser-history entry (see lib/backStack.ts), so a single
  // Back press closes just the top layer instead of leaving the app.
  const openPost = useCallback((id: number, mode: "comments" | "post" = "comments") => {
    setPostMode(mode);
    setPostId(id);
  }, []);

  const openUsers = useCallback((title: string, url: string) => {
    setUsers({ title, url });
  }, []);


  const onNavTouchStart = (event: React.TouchEvent<HTMLElement>) => {
    const touch = event.touches[0];
    navSwipeStart.current = { x: touch.clientX, y: touch.clientY, target: event.target };
  };
  const onNavTouchEnd = (event: React.TouchEvent<HTMLElement>) => {
    const start = navSwipeStart.current;
    navSwipeStart.current = null;
    if (!start || window.innerWidth > 900 || document.querySelector(".chat.open")) return;
    const target = start.target as Element | null;
    if (target?.closest("input,textarea,select,button,a,[data-profile-tabs-swipe],[data-swipe-locked],.car,.tray,.clips,.notes-track,.thumbs,.creator-shell,.call-overlay,.live-studio")) return;
    const end = event.changedTouches[0];
    const dx = end.clientX - start.x;
    const dy = end.clientY - start.y;
    if (Math.abs(dx) < 68 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
    const routes = ["/", "/explore", "/clips", "/messages", "/" + me.username];
    const current = pathname === "/" ? 0
      : pathname.startsWith("/explore") || pathname.startsWith("/tag") ? 1
      : pathname.startsWith("/clips") ? 2
      : pathname.startsWith("/messages") ? 3
      : /^\/[^/]+\/?$/.test(pathname) ? 4 : -1;
    if (current < 0) return;
    const next = Math.max(0, Math.min(routes.length - 1, current + (dx < 0 ? 1 : -1)));
    if (next !== current) router.push(routes[next]);
  };

  const refreshCounts = useCallback(() => {
    api<Counts>("/counts")
      .then((next) =>
        setCounts((prev) =>
          prev.notifications === next.notifications && prev.messages === next.messages ? prev : next,
        ),
      )
      .catch(() => {});
  }, []);

  useEffect(() => {
    const blockMediaMenu = (event: Event) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("img, video")) event.preventDefault();
    };
    const blockMediaDrag = (event: Event) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("img, video")) event.preventDefault();
    };
    document.addEventListener("contextmenu", blockMediaMenu);
    document.addEventListener("dragstart", blockMediaDrag);
    return () => {
      document.removeEventListener("contextmenu", blockMediaMenu);
      document.removeEventListener("dragstart", blockMediaDrag);
    };
  }, []);

  useEffect(() => {
    const iv = setInterval(() => !document.hidden && refreshCounts(), 12000);
    const vis = () => !document.hidden && refreshCounts();
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("gs:counts", refreshCounts);
    return () => {
      clearInterval(iv);
      document.removeEventListener("visibilitychange", vis);
      window.removeEventListener("gs:counts", refreshCounts);
    };
  }, [refreshCounts]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPending(null);
    setPostId(null);
    setUsers(null);
    setSharing(null);
    setChatSearch("");
  }, [pathname]);

  const overlayOpen = postId !== null || users !== null || create !== null || stories !== null || sharing !== null || hub !== null;
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("gs:overlay", { detail: overlayOpen }));
    document.documentElement.classList.toggle("overlay-open", overlayOpen);
    return () => document.documentElement.classList.remove("overlay-open");
  }, [overlayOpen]);

  // Hardware/keyboard volume-up unmutes the reel that is on screen. Some browsers expose
  // these keys as AudioVolumeUp / VolumeUp / keyCode 175; others consume them at OS level,
  // where the tap-to-unmute and the sound button stay the fallback.
  useEffect(() => {
    const isVolumeUp = (event: KeyboardEvent) =>
      event.key === "AudioVolumeUp" ||
      event.key === "VolumeUp" ||
      event.code === "AudioVolumeUp" ||
      event.code === "VolumeUp" ||
      event.keyCode === 175;
    const unmuteReel = (event: KeyboardEvent) => {
      if (!isVolumeUp(event)) return;
      const videos = Array.from(document.querySelectorAll<HTMLVideoElement>(".clips video"));
      const video = videos.find((candidate) => {
        const rect = candidate.getBoundingClientRect();
        return rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight;
      });
      if (!video) return;
      if (!video.muted && !muted) return;
      video.muted = false;
      setMuted(false);
      if (video.paused) video.play().catch(() => {});
    };
    window.addEventListener("keydown", unmuteReel, true);
    window.addEventListener("keyup", unmuteReel, true);
    return () => {
      window.removeEventListener("keydown", unmuteReel, true);
      window.removeEventListener("keyup", unmuteReel, true);
    };
  }, [muted]);

  useEffect(() => {
    if (pathname !== "/clips") return;
    const videos = Array.from(document.querySelectorAll<HTMLVideoElement>(".clips video"));
    if (overlayOpen) {
      videos.forEach((video) => video.pause());
      return;
    }
    videos.forEach((video) => {
      const rect = video.getBoundingClientRect();
      const visible = rect.bottom > 0 && rect.top < window.innerHeight;
      if (visible && !document.hidden) video.play().catch(() => {});
    });
  }, [overlayOpen, pathname]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = /INPUT|TEXTAREA/.test(t.tagName) || t.isContentEditable;
      if (pathname !== "/explore") return;
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        document.getElementById("gs-search")?.focus();
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [pathname]);

  const toast = useCallback((m: string) => {
    glassToast(m, { duration: 2800 });
  }, []);

  // Browser notifications when the tab is hidden and new activity arrives.
  const lastCounts = useRef<Counts | null>(null);
  useEffect(() => {
    const prev = lastCounts.current;
    lastCounts.current = counts;
    if (!prev || document.visibilityState === "visible") return;
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    const newNotifs = counts.notifications > prev.notifications;
    const newMsgs = counts.messages > prev.messages;
    if (!newNotifs && !newMsgs) return;
    try {
      new Notification("Pixora", {
        body: newMsgs && newNotifs ? "New messages and activity on Pixora" : newMsgs ? "You have new messages" : "New activity on your posts",
        tag: "pixora-activity",
      });
    } catch {}
  }, [counts]);

  // Daily time-limit tracking (Time management). Only visible time is counted.
  useEffect(() => {
    const tick = () => {
      if (document.hidden) return;
      try {
        const raw = JSON.parse(localStorage.getItem("gs-time-spent") || "null");
        const today = new Date().toDateString();
        const ms = (raw && raw.day === today ? Number(raw.ms) || 0 : 0) + 15000;
        localStorage.setItem("gs-time-spent", JSON.stringify({ day: today, ms }));
        const limit = Number(localStorage.getItem("gs-time-limit") || 0);
        if (!limit || ms < limit * 60000) return;
        const key = `gs-time-reminded-${today}`;
        if (localStorage.getItem(key) === String(limit)) return;
        localStorage.setItem(key, String(limit));
        glassToast(`Daily time limit reached — ${limit >= 60 ? Math.round(limit / 60) + " hour" : limit + " min"} on Pixora today. Take a little break!`, { duration: 6000 });
        if (typeof Notification !== "undefined" && Notification.permission === "granted") {
          try {
            new Notification("Pixora — time check", { body: "You've reached your daily time limit. Take a break!" });
          } catch {}
        }
      } catch {}
    };
    const iv = setInterval(tick, 15000);
    return () => clearInterval(iv);
  }, []);

  const app: App = useMemo(
    () => ({
      me,
      patchMe: (p) => setMe((m) => ({ ...m, ...p })),
      counts,
      chatSearch,
      setChatSearch,
      refreshCounts,
      toast,
      openPost,
      openCreate: (tab = "post") => setCreate({ tab }),
      openStories: (groups, start, highlightId, storyId) => setStories({ groups, start, highlightId, storyId }),
      openUsers,
      share: setSharing,
      muted,
      toggleMute: () => setMuted((m) => !m),
      openSettings: (screen = "settings") => setHub({ screen }),
    }),
    [me, counts, chatSearch, refreshCounts, toast, muted, openPost, openUsers],
  );

  const derived =
    pathname === "/"
      ? "feed"
      : pathname.startsWith("/explore") || pathname.startsWith("/tag")
        ? "explore"
        : pathname.startsWith("/clips")
          ? "clips"
          : pathname.startsWith("/messages")
            ? "chats"
            : pathname.startsWith("/activity")
              ? "activity"
              : pathname.startsWith("/settings")
                ? "settings"
                : pathname.toLowerCase() === `/${me.username}`
                  ? "me"
                  : null;
  const active = pending ?? derived;
  const isProfileRoute =
    /^\/[^/]+\/?$/.test(pathname) &&
    !["/explore", "/messages", "/activity", "/settings"].includes(pathname);
  const hideTop = pathname === "/clips" || pathname === "/activity" || pathname === "/messages" || isProfileRoute;

  const NAV = [
    { k: "feed", href: "/", label: "Feed", icon: "home" },
    { k: "explore", href: "/explore", label: "Explore", icon: "search" },
    { k: "clips", href: "/clips", label: "Clips", icon: "clips" },
    { k: "chats", href: "/messages", label: "Messages", icon: "chat", badge: counts.messages },
    { k: "activity", href: "/activity", label: "Activity", icon: "bell", badge: counts.notifications, hideM: true },
    { k: "me", href: `/${me.username}`, label: "Profile", icon: "user" },
    { k: "settings", href: "/settings", label: "Settings", icon: "settings", hideM: true },
  ];

  const checks = [
    [!!me.avatarUrl, "Add a profile photo"],
    [!!me.bio, "Add a bio"],
    [me.postCount > 0, "Share your first post"],
    [me.following >= 3, "Follow 3 people"],
    [!!me.website, "Add a website or link"],
  ] as const;
  const pct = Math.round((checks.filter((c) => c[0]).length / checks.length) * 100);
  const hint = checks.find((c) => !c[0])?.[1] ?? "Your profile is complete!";

  return (
    <AppCtx.Provider value={app}>
      <div className="bg">
        <i />
        <i />
        <i />
      </div>
      <div className={"app" + (pathname === "/" ? " home-mode" : "") + (pathname === "/messages" ? " messages-mode" : "") + (pathname === "/clips" ? " clips-mode no-top" : "") + (pathname === "/activity" ? " activity-mode no-top" : "") + (isProfileRoute ? " profile-mode no-top" : "")}>
        <aside className="side glass">
          <Link href="/" className="brand">
            <img className="logo-mark" src="/pixora-mark.svg" alt="" />
            <p>
              <b>Pixora</b>
              <small>Your social world</small>
            </p>
          </Link>
          <Liquid as="nav" activeKey={active} label="Main">
            {NAV.map((n) => (
              <Link
                key={n.k}
                href={n.href}
                data-k={n.k}
                className={"nav" + (active === n.k ? " on" : "") + (n.hideM ? " hide-m" : "")}
                aria-current={active === n.k ? "page" : undefined}
                aria-label={n.label}
                onClick={() => setPending(n.k)}
              >
                <Icon n={n.icon} />
                <span>{n.label}</span>
                {!!n.badge && <em>{n.badge > 99 ? "99+" : n.badge}</em>}
                {!!n.badge && <i className="badge nb2">{n.badge > 9 ? "9+" : n.badge}</i>}
              </Link>
            ))}
          </Liquid>
          <button className="btn lime hide-m" onClick={() => setCreate({ tab: "post" })}>
            <Icon n="plus" size={14} /> Create something
          </button>
          <div className="plan glass">
            <b>Profile {pct}% ready</b>
            <p className="sub">{hint}</p>
            <div className="b2" style={{ marginTop: 8 }}>
              <b key={pct} style={{ ["--w" as string]: pct + "%" }} />
            </div>
          </div>
          <Link href={`/${me.username}`} className="me row">
            <Avatar u={me} size={34} />
            <p style={{ minWidth: 0 }}>
              <b style={{ fontSize: 13, display: "block", overflow: "hidden", textOverflow: "ellipsis" }}>{me.name}</b>
              <span className="sub" style={{ display: "block" }}>
                @{me.username}
              </span>
            </p>
          </Link>
        </aside>
        <main>
          {!hideTop && pathname !== "/" && (
            <header className={"top glass" + (pathname === "/explore" || pathname === "/messages" ? " top-search-only" : "")}>
              {pathname === "/explore" ? (
                <Search />
              ) : pathname === "/messages" ? (
                <div className="search chat-search" role="search">
                  <Icon n="search" />
                  <input
                    id="gs-chat-search"
                    type="search"
                    value={chatSearch}
                    onChange={(e) => setChatSearch(e.target.value)}
                    placeholder="Search chats…"
                    aria-label="Search conversations"
                    autoComplete="off"
                  />
                  {chatSearch && <button type="button" className="chat-search-clear" aria-label="Clear chat search" onClick={() => setChatSearch("")}><Icon n="x" size={15} /></button>}
                </div>
              ) : (
                <>
                  <button className="ib lime" aria-label="Create post" onClick={() => setCreate({ tab: "post" })}>
                    <Icon n="plus" />
                  </button>
                  <Link href="/activity" className="ib" aria-label="Notifications" onClick={() => setPending("activity")}>
                    <Icon n="bell" />
                    {counts.notifications > 0 && <i className="badge">{counts.notifications > 9 ? "9+" : counts.notifications}</i>}
                  </Link>
                </>
              )}
            </header>
          )}
          <section id="view" aria-live="polite" onTouchStart={onNavTouchStart} onTouchEnd={onNavTouchEnd}>
            {pathname === "/" && (
              <header className="top glass home-top">
                <button className="ib lime" aria-label="Create post" onClick={() => setCreate({ tab: "post" })}>
                  <Icon n="plus" />
                </button>
                <Link href="/" className="top-wordmark" aria-label="Pixora home">Pixora</Link>
                <Link href="/activity" className="ib" aria-label="Notifications" onClick={() => setPending("activity")}>
                  <Icon n="bell" />
                  {counts.notifications > 0 && <i className="badge">{counts.notifications > 9 ? "9+" : counts.notifications}</i>}
                </Link>
              </header>
            )}
            {children}
          </section>
        </main>
      </div>

      {postId !== null && <PostModal id={postId} mode={postMode} onClose={() => setPostId(null)} />}
      {create && <CreateModal tab={create.tab} onClose={() => setCreate(null)} />}
      {stories && <StoryViewer groups={stories.groups} start={stories.start} highlightId={stories.highlightId} storyId={stories.storyId} onClose={() => setStories(null)} />}
      {users && <UsersModal title={users.title} url={users.url} onClose={() => setUsers(null)} />}
      {sharing !== null && <ShareSheet postId={sharing} onClose={() => setSharing(null)} />}
      {hub && <SettingsHub screen={hub.screen} onClose={() => setHub(null)} />}
      <CallNotifier />
      <GlassToaster side="bottom" align="center" offset={82} title="Pixora" labels={{ less: "Kam dikhao", clear: "Clear" }} />
    </AppCtx.Provider>
  );
}
