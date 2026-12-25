"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "@/lib/client";
import type { Counts, MeDTO, PostDTO, StoryGroup } from "@/lib/types";
import { AppCtx, type App, type AudioSelection, type AudioShareSelection, type SettingsSummary } from "./app";
import { Liquid } from "./Liquid";
import Search from "./Search";
import { Avatar, Icon } from "./ui";
import { ShareSheet, UsersModal } from "./Sheets";
import PostModal from "./PostModal";
import ReelViewer from "./ReelViewer";
import CreateModal from "./CreateModal";
import StoryViewer from "./StoryViewer";
import CallNotifier from "./CallNotifier";
import SettingsHub from "./SettingsHub";
import { GlassToaster, toast as glassToast } from "./liquid-glass/glass-toast";

export default function Shell({ initialMe, initialCounts, children }: { initialMe: MeDTO; initialCounts: Counts; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const viewRef = useRef<HTMLElement>(null);
  const [pullY, setPullY] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const refreshingRef = useRef(false);
  const [me, setMe] = useState<MeDTO>(initialMe);
  const meUsername = initialMe.username;
  const [counts, setCounts] = useState<Counts>(initialCounts);
  const [summary, setSummary] = useState<SettingsSummary | null>(null);
  const [chatSearch, setChatSearch] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [muted, setMuted] = useState(true);
  const [hub, setHub] = useState<null | { screen: string }>(null);
  const [postId, setPostId] = useState<number | null>(null);
  const [commentsPostId, setCommentsPostId] = useState<number | null>(null);
  const [postMode, setPostMode] = useState<"comments" | "post" | "clip-comments">("comments");
  const [reels, setReels] = useState<{ posts: PostDTO[]; index: number } | null>(null);
  const [create, setCreate] = useState<null | { tab: "post" | "vibe" | "clip"; audio?: AudioSelection }>(null);
  const [stories, setStories] = useState<null | { groups: StoryGroup[]; start: number; highlightId?: number; storyId?: number }>(null);
  const [users, setUsers] = useState<null | { title: string; url: string }>(null);
  const [sharing, setSharing] = useState<number | null>(null);
  const [sharingAudio, setSharingAudio] = useState<AudioShareSelection | null>(null);
  const [feedMenu, setFeedMenu] = useState(false);
  const [feedMode, setFeedMode] = useState<"following" | "favorites">("following");
  const feedSwitchRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!feedMenu) return;
    const onDown = (e: PointerEvent) => {
      if (!feedSwitchRef.current?.contains(e.target as Node)) setFeedMenu(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [feedMenu]);

  // Every overlay keeps its own browser-history entry (see lib/backStack.ts), so a single
  // Back press closes just the top layer instead of leaving the app.
  const openPost = useCallback((id: number, mode: "comments" | "post" | "clip-comments" = "comments") => {
    setCommentsPostId(null);
    setPostMode(mode);
    setPostId(id);
  }, []);

  const openReel = useCallback((posts: PostDTO[], index: number) => {
    if (!posts.length) return;
    setReels({ posts, index: Math.max(0, Math.min(posts.length - 1, index)) });
  }, []);

  const openUsers = useCallback((title: string, url: string) => {
    setUsers({ title, url });
  }, []);


  const refreshCounts = useCallback(() => {
    api<Counts>("/counts")
      .then((next) =>
        setCounts((prev) =>
          prev.notifications === next.notifications && prev.messages === next.messages ? prev : next,
        ),
      )
      .catch(() => {});
  }, []);

  const refreshSummary = useCallback(() => {
    api<SettingsSummary>("/settings/summary").then(setSummary).catch(() => {});
  }, []);

  const patchSummary = useCallback((patch: Partial<SettingsSummary> | ((current: SettingsSummary | null) => Partial<SettingsSummary>)) => {
    setSummary((current) => {
      if (!current) return current;
      const next = typeof patch === "function" ? patch(current) : patch;
      return { ...current, ...next };
    });
  }, []);

  useEffect(() => {
    refreshSummary();
    const onSummary = () => refreshSummary();
    window.addEventListener("gs:summary", onSummary);
    window.addEventListener("gs:stories", onSummary);
    window.addEventListener("gs:refresh", onSummary);
    return () => {
      window.removeEventListener("gs:summary", onSummary);
      window.removeEventListener("gs:stories", onSummary);
      window.removeEventListener("gs:refresh", onSummary);
    };
  }, [refreshSummary]);

  useEffect(() => {
    const editable = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      return !!el?.closest?.("input, textarea, select, [contenteditable='true'], [contenteditable='']");
    };
    const blockMenu = (event: Event) => {
      if (editable(event.target)) return;
      event.preventDefault();
    };
    const blockDrag = (event: Event) => {
      if (editable(event.target)) return;
      event.preventDefault();
    };
    const blockSelect = (event: Event) => {
      if (editable(event.target)) return;
      event.preventDefault();
    };
    document.addEventListener("contextmenu", blockMenu, true);
    document.addEventListener("dragstart", blockDrag, true);
    document.addEventListener("selectstart", blockSelect, true);
    return () => {
      document.removeEventListener("contextmenu", blockMenu, true);
      document.removeEventListener("dragstart", blockDrag, true);
      document.removeEventListener("selectstart", blockSelect, true);
    };
  }, []);

  useEffect(() => {
    const iv = setInterval(() => !document.hidden && refreshCounts(), 5000);
    const vis = () => !document.hidden && refreshCounts();
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("gs:counts", refreshCounts);
    window.addEventListener("gs:refresh", refreshCounts);
    return () => {
      clearInterval(iv);
      document.removeEventListener("visibilitychange", vis);
      window.removeEventListener("gs:counts", refreshCounts);
      window.removeEventListener("gs:refresh", refreshCounts);
    };
  }, [refreshCounts]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPending(null);
    setPostId(null);
    setCommentsPostId(null);
    setReels(null);
    setUsers(null);
    setSharing(null);
    setChatSearch("");
  }, [pathname]);

  const overlayOpen = postId !== null || commentsPostId !== null || reels !== null || users !== null || create !== null || stories !== null || sharing !== null || hub !== null;
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("gs:overlay", { detail: overlayOpen }));
    document.documentElement.classList.toggle("overlay-open", overlayOpen);
    return () => document.documentElement.classList.remove("overlay-open");
  }, [overlayOpen]);

  // The clip-comments sheet animates the already-playing feed video into a
  // compact preview. Keep a document-level state so the portalled sheet and
  // the original feed element can coordinate without mounting a second video.
  const clipCommentsOpen = postId !== null && postMode === "clip-comments";
  useEffect(() => {
    document.documentElement.classList.toggle("clip-comments-open", clipCommentsOpen);
    return () => document.documentElement.classList.remove("clip-comments-open");
  }, [clipCommentsOpen]);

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
      const videos = Array.from(document.querySelectorAll<HTMLVideoElement>(".clips .clip.active video"));
      const video = videos[0] ?? Array.from(document.querySelectorAll<HTMLVideoElement>(".clips video")).find((candidate) => {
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

  // A transparent reel-comments sheet must not pause or remount the active video.
  // All other overlays still pause playback while they are visible.
  useEffect(() => {
    if (pathname !== "/clips" || !overlayOpen) return;
    if (!document.querySelector(".ov:not(.clip-comments-mode),.sv,.hub-ov")) return;
    document.querySelectorAll<HTMLVideoElement>(".clips video").forEach((video) => video.pause());
  }, [overlayOpen, pathname]);

  // Main-tab swipe is instant; pull-to-refresh retains its vertical gesture.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const routes = ["/", "/explore", "/clips", "/messages", "/" + meUsername];
    const order = (p: string) =>
      p === "/" ? 0
        : p.startsWith("/explore") || p.startsWith("/tag") ? 1
          : p.startsWith("/clips") ? 2
            : p.startsWith("/messages") ? 3
              : /^\/[^/]+\/?$/.test(p) && !["/explore", "/messages", "/activity", "/settings"].includes(p) ? 4 : -1;
    const blocked = "input,textarea,select,[contenteditable='true'],[data-profile-tabs-swipe],[data-swipe-locked],.tray,.notes-track,.notes-tray,.thumbs,.creator-shell,.call-overlay,.live-studio,.hub-ov,.ov,.sv,.pm-menu,.menu,.search,.inbox-chips,.cl-s,.chat-person";
    type Gesture = {
      startX: number;
      startY: number;
      lastX: number;
      lastY: number;
      horizontal: boolean | null;
      eligible: boolean;
      pullEligible: boolean;
      carousel: HTMLElement | null;
      page: HTMLElement | null;
      width: number;
      pulling: boolean;
      pullStart: number;
    };
    let g: Gesture | null = null;

    const pageEl = () => view.querySelector<HTMLElement>(":scope > .page");
    const clearPage = (page: HTMLElement | null, transition = "") => {
      if (!page) return;
      page.style.transition = transition;
      page.style.transform = "";
      page.style.opacity = "";
      page.classList.remove("swiping");
    };

    const onStart = (event: TouchEvent) => {
      if (window.innerWidth > 900 || event.touches.length > 1) return;
      if (document.documentElement.classList.contains("overlay-open")) return;
      if (document.querySelector(".chat.open")) return;
      const touch = event.touches[0];
      const target = event.target as Element | null;
      const isEditable = !!target?.closest?.("input,textarea,select,[contenteditable='true']");
      const carousel = target?.closest?.(".car") as HTMLElement | null;
      const multiCarousel = carousel && carousel.scrollWidth > carousel.clientWidth + 8 ? carousel : null;
      const allowed = !target?.closest?.(blocked) && !isEditable;
      // Clips has its own full-height vertical scroller. Pull-to-refresh is only
      // allowed when that scroller is already at its first item; otherwise a
      // downward gesture must reveal the previous clip natively.
      const clipsScroller = pathname === "/clips" ? view.querySelector<HTMLElement>(".clips") : pathname === "/messages" ? view.querySelector<HTMLElement>(".chat .cl") : null;
      const pullScroller = clipsScroller ?? view;
      const pullStart = pullScroller.scrollTop;
      // On Clips, pull-to-refresh exists only at the very first clip
      // (scrollTop ~0 when the finger lands). Starting the gesture on any
      // later clip can never become a refresh, even if the native scroller
      // reaches the top during that same swipe: it just reveals the
      // previous clip, like Instagram.
      const atClipsTop = pathname !== "/clips" || pullStart <= 1;
      g = {
        startX: touch.clientX,
        startY: touch.clientY,
        lastX: touch.clientX,
        lastY: touch.clientY,
        horizontal: null,
        eligible: allowed,
        pullEligible: allowed && atClipsTop && pullStart <= 1,
        carousel: multiCarousel,
        page: pageEl(),
        width: window.innerWidth,
        pulling: false,
        pullStart,
      };
    };

    const onMove = (event: TouchEvent) => {
      if (!g || event.touches.length > 1) return;
      const touch = event.touches[0];
      g.lastX = touch.clientX;
      g.lastY = touch.clientY;
      const dx = touch.clientX - g.startX;
      const dy = touch.clientY - g.startY;
      if (g.horizontal === null) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        g.horizontal = Math.abs(dx) > Math.abs(dy) * 1.15;
        if (g.horizontal) {
          if (!g.eligible) {
            g = null;
            return;
          }
          // A multi-image carousel scrolls itself while it has room in that direction;
          // only an outward swipe at its edge switches tabs.
          const carousel = g.carousel;
          if (carousel) {
            const max = carousel.scrollWidth - carousel.clientWidth - 4;
            const canScroll = dx < 0 ? carousel.scrollLeft < max : carousel.scrollLeft > 4;
            if (canScroll) {
              g = null;
              return;
            }
          }
        }
        const clipsScroller = pathname === "/clips" ? view.querySelector<HTMLElement>(".clips") : pathname === "/messages" ? view.querySelector<HTMLElement>(".chat .cl") : null;
        const pullScroller = clipsScroller ?? view;
        if (!g.horizontal && dy > 12 && g.pullStart <= 1 && g.pullEligible && pullScroller.scrollTop <= 1) {
          g.pulling = true;
        }
      }
      if (g.horizontal) {
        if (!g.eligible) return;
        // No following-page animation; only commit navigation when the swipe ends.
        event.preventDefault();
      } else if (g.pulling && !refreshingRef.current) {
        event.preventDefault();
        const dist = Math.min(110, Math.max(0, (dy - 8) * 0.5));
        setPullY(dist);
        const page = g.page ?? pageEl();
        if (page) {
          page.style.transition = "none";
          page.style.transform = `translate3d(0,${dist}px,0)`;
          page.classList.add("swiping");
        }
      }
    };

    const onEnd = () => {
      if (!g) return;
      const gesture = g;
      g = null;
      if (refreshingRef.current) {
        clearPage(gesture.page ?? pageEl(), "transform .28s cubic-bezier(.22,1,.36,1)");
        return;
      }
      if (gesture.pulling) {
        const dist = Math.min(110, Math.max(0, (gesture.lastY - gesture.startY - 8) * 0.5));
        if (dist >= 56) {
          refreshingRef.current = true;
          setRefreshing(true);
          setPullY(46);
          const page = gesture.page ?? pageEl();
          if (page) {
            page.style.transition = "transform .24s cubic-bezier(.22,1,.36,1)";
            page.style.transform = "translate3d(0,46px,0)";
            page.classList.remove("swiping");
          }
          window.dispatchEvent(new Event("gs:refresh"));
          window.setTimeout(() => {
            refreshingRef.current = false;
            setRefreshing(false);
            setPullY(0);
            clearPage(pageEl(), "transform .28s cubic-bezier(.22,1,.36,1)");
          }, 650);
        } else {
          setPullY(0);
          clearPage(gesture.page ?? pageEl(), "transform .28s cubic-bezier(.22,1,.36,1)");
        }
        return;
      }
      if (gesture.horizontal && gesture.eligible) {
        const dx = gesture.lastX - gesture.startX;
        const current = order(pathname);
        const direction = dx < 0 ? 1 : -1;
        const nextIndex = current + direction;
        const threshold = Math.min(84, gesture.width * 0.2);
        if (current >= 0 && nextIndex >= 0 && nextIndex < routes.length && Math.abs(dx) >= threshold) {
          router.push(routes[nextIndex]);
        }
        return;
      }
      clearPage(gesture.page ?? pageEl());
    };

    view.addEventListener("touchstart", onStart, { passive: true });
    view.addEventListener("touchmove", onMove, { passive: false });
    view.addEventListener("touchend", onEnd, { passive: true });
    view.addEventListener("touchcancel", onEnd, { passive: true });
    return () => {
      view.removeEventListener("touchstart", onStart);
      view.removeEventListener("touchmove", onMove);
      view.removeEventListener("touchend", onEnd);
      view.removeEventListener("touchcancel", onEnd);
    };
  }, [pathname, meUsername, router]);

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
      new Notification("Pinclips", {
        body: newMsgs && newNotifs ? "New messages and activity on Pinclips" : newMsgs ? "You have new messages" : "New activity on your posts",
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
        glassToast(`Daily time limit reached — ${limit >= 60 ? Math.round(limit / 60) + " hour" : limit + " min"} on Pinclips today. Take a little break!`, { duration: 6000 });
        if (typeof Notification !== "undefined" && Notification.permission === "granted") {
          try {
            new Notification("Pinclips — time check", { body: "You've reached your daily time limit. Take a break!" });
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
      summary,
      patchSummary,
      refreshSummary,
      chatSearch,
      setChatSearch,
      refreshCounts,
      toast,
      openPost,
      openReel,
      openCreate: (tab = "post", audio) => setCreate({ tab, audio }),
      openStories: (groups, start, highlightId, storyId) => setStories({ groups, start, highlightId, storyId }),
      openUsers,
      share: setSharing,
      shareAudio: setSharingAudio,
      muted,
      toggleMute: () => setMuted((m) => !m),
      openSettings: (screen = "settings") => setHub({ screen }),
      hubOpen: hub !== null,
    }),
    [me, counts, summary, patchSummary, refreshSummary, chatSearch, refreshCounts, toast, muted, openPost, openReel, openUsers, hub],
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
  const hideTop = pathname === "/clips" || pathname === "/activity" || pathname === "/messages" || pathname.startsWith("/audio/") || pathname === "/settings" || isProfileRoute;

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
      <div className={"app" + (pathname === "/" ? " home-mode" : "") + (pathname === "/messages" ? " messages-mode" : "") + (pathname === "/clips" ? " clips-mode no-top" : "") + (pathname === "/activity" ? " activity-mode no-top" : "") + (pathname.startsWith("/audio/") ? " audio-mode no-top" : "") + (pathname === "/settings" ? " settings-mode no-top" : "") + (isProfileRoute ? " profile-mode no-top" : "")}>
        <aside className="side glass">
          <Link href="/" className="brand">
            <img className="logo-mark" src="/pixora-brand.jpg" alt="" />
            <p>
              <b>Pinclips</b>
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
            <Icon n="plus" size={14} /> Create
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
          <div className={"ptr" + (refreshing ? " on" : "")} aria-hidden={!refreshing && pullY === 0} style={{ ["--py" as string]: pullY + "px", opacity: Math.min(1, pullY / 56) }}>
            <span className={refreshing || pullY > 8 ? "ptr-spin" : "ptr-dot"} />
          </div>
          <section id="view" aria-live="polite" ref={viewRef}>
            {pathname === "/" && (
              <header className="top glass home-top">
                <button className="ib lime" aria-label="Create post" onClick={() => setCreate({ tab: "post" })}>
                  <Icon n="plus" />
                </button>
                {/* Instagram's feed switcher: Following vs Favorites */}
                <div className="feed-switch" ref={feedSwitchRef}>
                  <button
                    className="top-wordmark feed-switch-btn"
                    aria-haspopup="menu"
                    aria-expanded={feedMenu}
                    aria-label="Switch feed"
                    onClick={() => setFeedMenu((v) => !v)}
                  >
                    Pinclips
                  </button>
                  {feedMenu && (
                    <div className="feed-switch-menu" role="menu" aria-label="Feed">
                      <button
                        type="button"
                        role="menuitemradio"
                        aria-checked={feedMode === "following"}
                        className={feedMode === "following" ? "on" : ""}
                        onClick={() => { setFeedMode("following"); setFeedMenu(false); window.dispatchEvent(new CustomEvent("gs:feed-mode", { detail: "following" })); }}
                      >
                        <span><b>Following</b><small>Posts from people you follow</small></span>
                        {feedMode === "following" && <Icon n="check" size={15} />}
                      </button>
                      <button
                        type="button"
                        role="menuitemradio"
                        aria-checked={feedMode === "favorites"}
                        className={feedMode === "favorites" ? "on" : ""}
                        onClick={() => { setFeedMode("favorites"); setFeedMenu(false); window.dispatchEvent(new CustomEvent("gs:feed-mode", { detail: "favorites" })); }}
                      >
                        <span><b>Favorites</b><small>Only your favorited accounts</small></span>
                        {feedMode === "favorites" && <Icon n="check" size={15} />}
                      </button>
                    </div>
                  )}
                </div>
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

      {reels && <ReelViewer posts={reels.posts} start={reels.index} onClose={() => setReels(null)} />}
      {postId !== null && <PostModal id={postId} mode={postMode} onClose={() => { setPostId(null); setCommentsPostId(null); }} onOpenComments={postMode === "post" ? () => setCommentsPostId(postId) : undefined} />}
      {commentsPostId !== null && <PostModal id={commentsPostId} mode="comments" onClose={() => setCommentsPostId(null)} />}
      {create && <CreateModal tab={create.tab} initialAudio={create.audio} onClose={() => setCreate(null)} />}
      {stories && <StoryViewer groups={stories.groups} start={stories.start} highlightId={stories.highlightId} storyId={stories.storyId} onClose={() => setStories(null)} />}
      {users && <UsersModal title={users.title} url={users.url} onClose={() => setUsers(null)} />}
      {sharing !== null && <ShareSheet postId={sharing} onClose={() => setSharing(null)} />}
      {sharingAudio && <ShareSheet audio={sharingAudio} onClose={() => setSharingAudio(null)} />}
      {hub && <SettingsHub screen={hub.screen} onClose={() => setHub(null)} />}
      <CallNotifier />
      <GlassToaster side="bottom" align="center" offset={82} title="Pinclips" labels={{ less: "Show less", clear: "Clear" }} gather={false} />
    </AppCtx.Provider>
  );
}
