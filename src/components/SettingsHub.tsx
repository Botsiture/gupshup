"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/client";
import { closeBackLayer, pushBackLayer } from "@/lib/backStack";
import type { PostDTO, UserLite, UserSettings } from "@/lib/types";
import { useApp } from "./app";
import { PostGrid } from "./Grid";
import { Avatar, FollowBtn, Icon, Spinner } from "./ui";
import { GlassTabs } from "./liquid-glass/glass-tabs";
import { Switch } from "./liquid-glass/controls/Switch";
import { GlassButton } from "./liquid-glass/glass-button";

type Summary = {
  closeFriends: number;
  blocked: number;
  muted: number;
  favorites: number;
  saved: number;
  archived: number;
  highlights: number;
  requests: number;
  notifications: number;
};

type Arch = { id: number; url: string; type: string; text: string; bg: string; createdAt: string };
type SavedAudioDTO = { audioKey: string; title: string; count: number; username: string; name: string; avatarUrl: string | null; createdAt: string };

const TITLES: Record<string, string> = {
  privacy: "Profile privacy",
  closeFriends: "Close Friends",
  blocked: "Blocked",
  storyPrivacy: "Story privacy",
  replies: "Messages and story replies",
  tags: "Tags and mentions",
  comments: "Comments",
  sharing: "Sharing and reuse",
  notifications: "Notifications",
  time: "Time management",
  favorites: "Favorites",
  muted: "Muted accounts",
  contentPrefs: "Content preferences",
  saved: "Saved",
  archive: "Archive",
  archiveDownload: "Archiving and downloading",
  device: "Device permissions",
  accessibility: "Accessibility",
  dataUsage: "Data usage and media quality",
  follow: "Follow and invite friends",
};

const normalize = (s: unknown): UserSettings => (s && typeof s === "object" ? (s as UserSettings) : {});

function accentHex() {
  if (typeof document === "undefined") return "#ff62d2";
  const v = getComputedStyle(document.documentElement).getPropertyValue("--lime").trim();
  return v || "#ff62d2";
}

function limitOptions() {
  return [
    { value: "0", label: "Off" },
    { value: "15", label: "15 min" },
    { value: "30", label: "30 min" },
    { value: "60", label: "1 hour" },
    { value: "120", label: "2 hours" },
  ];
}

function readLimit(): string {
  try {
    return localStorage.getItem("gs-time-limit") || "0";
  } catch {
    return "0";
  }
}

function readSpentToday(): number {
  try {
    const raw = JSON.parse(localStorage.getItem("gs-time-spent") || "null");
    const today = new Date().toDateString();
    return raw && raw.day === today ? Number(raw.ms) || 0 : 0;
  } catch {
    return 0;
  }
}

export default function SettingsHub({ screen: initial, onClose }: { screen: string; onClose: () => void }) {
  const { me, patchMe, toast, patchSummary } = useApp();
  const [stack, setStack] = useState<string[]>([initial]);
  const [navDir, setNavDir] = useState<"in" | "back" | "none">("none");
  const screen = stack[stack.length - 1];
  const stackRef = useRef(stack);
  useEffect(() => {
    stackRef.current = stack;
  }, [stack]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [settings, setSettings] = useState<UserSettings>(() => normalize(me.settings));
  const settingsRef = useRef(settings);
  const pendingSettings = useRef(0);
  const settingsSeq = useRef(0);
  const settingsQueue = useRef<Promise<boolean>>(Promise.resolve(true));
  const [accent] = useState(accentHex);
  const [cf, setCf] = useState<UserLite[] | null>(null);
  const [cfFollowers, setCfFollowers] = useState<UserLite[] | null>(null);
  const [blockedList, setBlockedList] = useState<UserLite[] | null>(null);
  const [favs, setFavs] = useState<UserLite[] | null>(null);
  const [following, setFollowing] = useState<UserLite[] | null>(null);
  const [mutedList, setMutedList] = useState<UserLite[] | null>(null);
  const [favFeed, setFavFeed] = useState<PostDTO[] | null>(null);
  const [saved, setSaved] = useState<PostDTO[] | null>(null);
  const [savedAudios, setSavedAudios] = useState<SavedAudioDTO[] | null>(null);
  const [savedTab, setSavedTab] = useState<"reels" | "audio">("reels");
  const [archive, setArchive] = useState<Arch[] | null>(null);
  const [suggested, setSuggested] = useState<UserLite[] | null>(null);
  const [calm, setCalm] = useState(false);
  const [dataSaver, setDataSaver] = useState(false);
  const [limit, setLimit] = useState("0");
  const [spent, setSpent] = useState(0);
  const [word, setWord] = useState("");
  const [perm, setPerm] = useState<NotificationPermission | "unsupported">("default");
  const [pushReady, setPushReady] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);

  const loadSummary = useCallback(() => {
    api<Summary>("/settings/summary").then(setSummary).catch(() => {});
  }, []);

  useEffect(() => {
    loadSummary();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCalm(document.documentElement.classList.contains("calm"));
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDataSaver(document.documentElement.classList.contains("data-saver"));
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLimit(readLimit());
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSpent(readSpentToday());
    if (typeof Notification !== "undefined") setPerm(Notification.permission);
    else setPerm("unsupported");
  }, [loadSummary]);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    let alive = true;
    navigator.serviceWorker.getRegistration("/")
      .then((registration) => registration?.pushManager.getSubscription() ?? null)
      .then((subscription) => { if (alive) setPushReady(!!subscription); })
      .catch(() => { if (alive) setPushReady(false); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    if (pendingSettings.current > 0) return;
    const next = normalize(me.settings);
    settingsRef.current = next;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSettings(next);
  }, [me.settings]);

  // Each screen of the hub is one browser-history entry: Back steps through screens,
  // then closes the hub, and never leaves the app from a sub-screen.
  const layerKeys = useRef<string[]>([]);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef(0);
  const closingRef = useRef(false);
  const closeHubRef = useRef<() => void>(() => {});
  useEffect(() => {
    const key = pushBackLayer(() => closeHubRef.current());
    layerKeys.current = [key];
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.clearTimeout(closeTimer.current);
      document.body.style.overflow = oldOverflow;
      const keys = layerKeys.current;
      layerKeys.current = [];
      keys.forEach((k) => closeBackLayer(k));
    };
  }, []);

  const closeHub = () => {
    if (closingRef.current) return;
    closingRef.current = true;
    const keys = layerKeys.current;
    layerKeys.current = [];
    keys.forEach((k) => closeBackLayer(k));
    setClosing(true);
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      closingRef.current = false;
      setClosing(false);
      onCloseRef.current();
    }, 220);
  };
  useEffect(() => {
    closeHubRef.current = closeHub;
  });

  const pushScreen = (next: string) => {
    let key = "";
    key = pushBackLayer(() => {
      layerKeys.current = layerKeys.current.filter((k) => k !== key);
      setNavDir("back");
      setStack((s) => s.slice(0, -1));
    });
    layerKeys.current.push(key);
    setNavDir("in");
    setStack((s) => [...s, next]);
  };
  const goBack = () => {
    const keys = layerKeys.current;
    const key = keys[keys.length - 1];
    if (stack.length > 1) {
      keys.pop();
      if (key) closeBackLayer(key);
      setNavDir("back");
      setStack((s) => s.slice(0, -1));
    } else {
      keys.pop();
      if (key) closeBackLayer(key);
      closeHub();
    }
  };
  const goBackRef = useRef(goBack);
  useEffect(() => {
    goBackRef.current = goBack;
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      goBackRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Settings saves are queued so a rapid tap (Close Friends -> Everyone) cannot let an
  // older response overwrite the latest choice; only the newest request's answer is applied.
  const patchSettings = (patch: Partial<UserSettings>): Promise<boolean> => {
    const previous = settingsRef.current;
    const optimistic = { ...previous, ...patch };
    settingsRef.current = optimistic;
    setSettings(optimistic);
    patchMe({ settings: optimistic });
    pendingSettings.current += 1;
    const seq = ++settingsSeq.current;
    const run = async (): Promise<boolean> => {
      try {
        const d = await api<{ settings: UserSettings }>("/me/settings", { method: "PATCH", body: patch });
        pendingSettings.current = Math.max(0, pendingSettings.current - 1);
        if (seq === settingsSeq.current) {
          const next = normalize(d.settings);
          settingsRef.current = next;
          setSettings(next);
          patchMe({ settings: next });
        }
        return true;
      } catch (e) {
        pendingSettings.current = Math.max(0, pendingSettings.current - 1);
        if (seq === settingsSeq.current) {
          settingsRef.current = previous;
          setSettings(previous);
          patchMe({ settings: previous });
        }
        toast((e as Error).message);
        return false;
      }
    };
    const nextPromise = settingsQueue.current.then(run, run);
    settingsQueue.current = nextPromise.catch(() => false);
    return nextPromise;
  };

  const privateSeq = useRef(0);
  const hideLikesSeq = useRef(0);
  const setPrivate = async (v: boolean) => {
    const seq = ++privateSeq.current;
    patchMe({ isPrivate: v });
    try {
      const d = await api<{ me: typeof me }>("/me", { method: "PATCH", body: { isPrivate: v } });
      if (seq !== privateSeq.current) return;
      patchMe({ isPrivate: d.me.isPrivate });
      toast(v ? "Your account is now private" : "Your account is now public");
    } catch (e) {
      if (seq !== privateSeq.current) return;
      patchMe({ isPrivate: !v });
      toast((e as Error).message);
    }
  };

  const setHideLikes = async (v: boolean) => {
    const seq = ++hideLikesSeq.current;
    patchMe({ hideLikes: v });
    try {
      const d = await api<{ me: typeof me }>("/me", { method: "PATCH", body: { hideLikes: v } });
      if (seq !== hideLikesSeq.current) return;
      patchMe({ hideLikes: d.me.hideLikes });
      toast(v ? "Like counts are now hidden" : "Like counts are now visible");
    } catch (e) {
      if (seq !== hideLikesSeq.current) return;
      patchMe({ hideLikes: !v });
      toast((e as Error).message);
    }
  };

  // screen data loaders
  useEffect(() => {
    let alive = true;
    if (screen === "closeFriends") {
      Promise.all([
        api<{ items: UserLite[] }>("/close-friends"),
        api<{ items: UserLite[] }>(`/users/${me.username}/followers`),
      ])
        .then(([a, b]) => {
          if (!alive) return;
          setCf(a.items);
          setCfFollowers(b.items);
        })
        .catch(() => {
          if (!alive) return;
          setCf([]);
          setCfFollowers([]);
        });
    } else if (screen === "blocked") {
      api<{ items: UserLite[] }>("/blocked")
        .then((d) => alive && setBlockedList(d.items))
        .catch(() => alive && setBlockedList([]));
    } else if (screen === "favorites") {
      Promise.all([
        api<{ items: UserLite[] }>("/favorites"),
        api<{ items: UserLite[] }>(`/users/${me.username}/following`),
        api<{ items: PostDTO[] }>("/feed?favorites=1").catch(() => ({ items: [] })),
      ])
        .then(([a, b, c]) => {
          if (!alive) return;
          setFavs(a.items);
          setFollowing(b.items);
          setFavFeed(c.items);
        })
        .catch(() => {
          if (!alive) return;
          setFavs([]);
          setFollowing([]);
          setFavFeed([]);
        });
    } else if (screen === "muted") {
      Promise.all([
        api<{ items: UserLite[] }>("/mutes"),
        api<{ items: UserLite[] }>(`/users/${me.username}/following`),
      ])
        .then(([a, b]) => {
          if (!alive) return;
          setMutedList(a.items);
          setFollowing(b.items);
        })
        .catch(() => {
          if (!alive) return;
          setMutedList([]);
          setFollowing([]);
        });
    } else if (screen === "saved") {
      Promise.all([
        api<{ items: PostDTO[] }>("/saved"),
        api<{ items: SavedAudioDTO[] }>("/saved/audio"),
      ])
        .then(([posts, audios]) => {
          if (!alive) return;
          setSaved(posts.items.filter((post) => post.kind === "reel"));
          setSavedAudios(audios.items);
        })
        .catch(() => {
          if (!alive) return;
          setSaved([]);
          setSavedAudios([]);
        });
    } else if (screen === "archive") {
      api<{ items: Arch[] }>("/stories/archive")
        .then((d) => alive && setArchive(d.items))
        .catch(() => alive && setArchive([]));
    } else if (screen === "follow") {
      api<{ items: UserLite[] }>("/suggestions?limit=12")
        .then((d) => alive && setSuggested(d.items))
        .catch(() => alive && setSuggested([]));
    }
    return () => {
      alive = false;
    };
  }, [screen, me.username]);

  const toggleCloseFriend = (u: UserLite, on: boolean) => {
    // Optimistic: lists, toast and the menu count update on the tap.
    if (on) {
      setCf((l) => [u, ...(l ?? [])]);
      setCfFollowers((l) => (l ?? []).filter((x) => x.id !== u.id));
    } else {
      setCf((l) => (l ?? []).filter((x) => x.id !== u.id));
      setCfFollowers((l) => [u, ...(l ?? []).filter((x) => x.id !== u.id)]);
    }
    setSummary((s) => (s ? { ...s, closeFriends: Math.max(0, s.closeFriends + (on ? 1 : -1)) } : s));
    patchSummary((s) => ({ closeFriends: Math.max(0, (s?.closeFriends ?? 0) + (on ? 1 : -1)) }));
    toast(on ? `@${u.username} added to Close Friends` : `@${u.username} removed from Close Friends`);
    api(`/users/${encodeURIComponent(u.username)}/close-friends`, { body: { on } }).catch((e) => {
      if (on) {
        setCf((l) => (l ?? []).filter((x) => x.id !== u.id));
        setCfFollowers((l) => [u, ...(l ?? []).filter((x) => x.id !== u.id)]);
      } else {
        setCf((l) => [u, ...(l ?? [])]);
        setCfFollowers((l) => (l ?? []).filter((x) => x.id !== u.id));
      }
      setSummary((s) => (s ? { ...s, closeFriends: Math.max(0, s.closeFriends + (on ? -1 : 1)) } : s));
      patchSummary((s) => ({ closeFriends: Math.max(0, (s?.closeFriends ?? 0) + (on ? -1 : 1)) }));
      toast((e as Error).message);
    });
  };

  const unblock = (u: UserLite) => {
    setBlockedList((l) => (l ?? []).filter((x) => x.id !== u.id));
    setSummary((s) => (s ? { ...s, blocked: Math.max(0, s.blocked - 1) } : s));
    patchSummary((s) => ({ blocked: Math.max(0, (s?.blocked ?? 0) - 1) }));
    toast("Account unblocked");
    api(`/users/${encodeURIComponent(u.username)}/block`, { body: { on: false } }).catch((e) => {
      setBlockedList((l) => [u, ...(l ?? [])]);
      setSummary((s) => (s ? { ...s, blocked: s.blocked + 1 } : s));
      patchSummary((s) => ({ blocked: (s?.blocked ?? 0) + 1 }));
      toast((e as Error).message);
    });
  };

  const toggleFavorite = (u: UserLite, on: boolean) => {
    if (on) {
      setFavs((l) => [u, ...(l ?? [])]);
      setFollowing((l) => (l ?? []).map((x) => (x.id === u.id ? { ...x, isFavorite: true } : x)));
    } else {
      setFavs((l) => (l ?? []).filter((x) => x.id !== u.id));
      setFollowing((l) => (l ?? []).map((x) => (x.id === u.id ? { ...x, isFavorite: false } : x)));
    }
    setSummary((s) => (s ? { ...s, favorites: Math.max(0, s.favorites + (on ? 1 : -1)) } : s));
    patchSummary((s) => ({ favorites: Math.max(0, (s?.favorites ?? 0) + (on ? 1 : -1)) }));
    toast(on ? `@${u.username} added to Favorites` : `@${u.username} removed from Favorites`);
    api(`/users/${encodeURIComponent(u.username)}/favorite`, { body: { on } }).catch((e) => {
      if (on) {
        setFavs((l) => (l ?? []).filter((x) => x.id !== u.id));
        setFollowing((l) => (l ?? []).map((x) => (x.id === u.id ? { ...x, isFavorite: false } : x)));
      } else {
        setFavs((l) => [u, ...(l ?? [])]);
        setFollowing((l) => (l ?? []).map((x) => (x.id === u.id ? { ...x, isFavorite: true } : x)));
      }
      setSummary((s) => (s ? { ...s, favorites: Math.max(0, s.favorites + (on ? -1 : 1)) } : s));
      patchSummary((s) => ({ favorites: Math.max(0, (s?.favorites ?? 0) + (on ? -1 : 1)) }));
      toast((e as Error).message);
    });
  };

  const toggleMute = (u: UserLite, on: boolean) => {
    if (on) {
      setMutedList((l) => [u, ...(l ?? [])]);
      setFollowing((l) => (l ?? []).map((x) => (x.id === u.id ? { ...x, isMuted: true } : x)));
    } else {
      setMutedList((l) => (l ?? []).filter((x) => x.id !== u.id));
      setFollowing((l) => (l ?? []).map((x) => (x.id === u.id ? { ...x, isMuted: false } : x)));
    }
    setSummary((s) => (s ? { ...s, muted: Math.max(0, s.muted + (on ? 1 : -1)) } : s));
    patchSummary((s) => ({ muted: Math.max(0, (s?.muted ?? 0) + (on ? 1 : -1)) }));
    toast(on ? `@${u.username} muted` : `@${u.username} unmuted`);
    api(`/users/${encodeURIComponent(u.username)}/mute`, { body: { on } }).catch((e) => {
      if (on) {
        setMutedList((l) => (l ?? []).filter((x) => x.id !== u.id));
        setFollowing((l) => (l ?? []).map((x) => (x.id === u.id ? { ...x, isMuted: false } : x)));
      } else {
        setMutedList((l) => [u, ...(l ?? [])]);
        setFollowing((l) => (l ?? []).map((x) => (x.id === u.id ? { ...x, isMuted: true } : x)));
      }
      setSummary((s) => (s ? { ...s, muted: Math.max(0, s.muted + (on ? -1 : 1)) } : s));
      patchSummary((s) => ({ muted: Math.max(0, (s?.muted ?? 0) + (on ? -1 : 1)) }));
      toast((e as Error).message);
    });
  };

  const addWord = async () => {
    const w = word.trim().toLowerCase();
    if (w.length < 2) {
      toast("Type at least 2 letters");
      return;
    }
    const current = settings.mutedWords ?? [];
    if (current.includes(w)) {
      toast("That word is already hidden");
      return;
    }
    const ok = await patchSettings({ mutedWords: [...current, w].slice(0, 20) });
    if (ok) {
      setWord("");
      toast("Word hidden from your feed");
    }
  };

  const removeWord = async (w: string) => {
    await patchSettings({ mutedWords: (settings.mutedWords ?? []).filter((x) => x !== w) });
  };

  const copyProfileLink = async () => {
    try {
      await navigator.clipboard.writeText(`${location.origin}/${me.username}`);
      toast("Profile link copied");
    } catch {
      toast("Could not copy the link");
    }
  };

  const downloadData = async () => {
    if (exportBusy) return;
    setExportBusy(true);
    try {
      const d = await api<Record<string, unknown>>("/me/export");
      const blob = new Blob([JSON.stringify(d, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `pixora-${me.username}-data.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast("Your data download has started");
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setExportBusy(false);
    }
  };

  const enableNotifications = async () => {
    if (typeof Notification === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      toast("This browser doesn't support Web Push notifications.");
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      setPerm(permission);
      if (permission !== "granted") {
        toast(permission === "denied" ? "Notifications blocked in browser settings" : "Notifications not enabled");
        return;
      }
      const keyData = await api<{ publicKey: string }>("/push/vapid-public-key");
      if (!keyData.publicKey) throw new Error("Web Push keys aren't configured on the server yet.");
      const registration = await navigator.serviceWorker.register("/pinclips-sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      const appKey = keyData.publicKey.replace(/-/g, "+").replace(/_/g, "/");
      const binary = atob(appKey + "=".repeat((4 - (appKey.length % 4)) % 4));
      const applicationServerKey = Uint8Array.from(binary, (char) => char.charCodeAt(0));
      const subscription = await registration.pushManager.getSubscription() ?? await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey as BufferSource,
      });
      await api("/push/subscriptions", { body: subscription.toJSON() });
      setPushReady(true);
      toast("Push notifications enabled on this device.");
    } catch (error) {
      toast((error as Error).message || "Couldn't enable push notifications.");
    }
  };

  const disableNotifications = async () => {
    try {
      const registration = await navigator.serviceWorker.getRegistration("/");
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await api("/push/subscriptions", { method: "DELETE", body: { endpoint: subscription.endpoint } });
        await subscription.unsubscribe();
      }
      setPushReady(false);
      toast("Push notifications disabled on this device.");
    } catch (error) {
      toast((error as Error).message || "Couldn't disable push notifications.");
    }
  };

  const setCalmMode = (v: boolean) => {
    setCalm(v);
    document.documentElement.classList.toggle("calm", v);
    try {
      localStorage.setItem("gs-calm", v ? "1" : "0");
    } catch {}
    toast(v ? "Calm mode on" : "Calm mode off");
  };

  const setDataSaverMode = (v: boolean) => {
    setDataSaver(v);
    document.documentElement.classList.toggle("data-saver", v);
    try {
      localStorage.setItem("gs-data-saver", v ? "1" : "0");
    } catch {}
    window.dispatchEvent(new CustomEvent("gs:datasaver", { detail: v }));
    toast(v ? "Data saver on" : "Data saver off");
  };

  const setTimeLimit = (v: string) => {
    setLimit(v);
    try {
      localStorage.setItem("gs-time-limit", v);
    } catch {}
    toast(v === "0" ? "Daily time limit off" : `Daily limit set to ${limitOptions().find((o) => o.value === v)?.label ?? v}`);
  };


  const title = TITLES[screen] ?? "Settings and activity";
  const availableCf = useMemo(
    () => (cfFollowers ?? []).filter((u) => !(cf ?? []).some((c) => c.id === u.id)),
    [cfFollowers, cf],
  );

  const switchRow = (icon: string, label: string, desc: string, checked: boolean, onChange: ((v: boolean) => void) | keyof UserSettings, key: string) => (
    <div className="sh-toggle" key={key}>
      <span className="sh-ic"><Icon n={icon} /></span>
      <div className="sh-tx"><b>{label}</b><small>{desc}</small></div>
      <Switch
        label=""
        checked={checked}
        onChange={typeof onChange === "function" ? onChange : (v) => void patchSettings({ [onChange]: v })}
        color={accent}
      />
    </div>
  );

  return (
    <div className={"hub-ov open" + (closing ? " closing" : "")} onMouseDown={(e) => e.target === e.currentTarget && closeHub()}>
      <div className="hub" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sh-head">
          <button className="sh-back" aria-label="Back" onClick={goBack}><Icon n="back" /></button>
          <h2>{title}</h2>
          <button className="sh-back" aria-label="Close" onClick={closeHub}><Icon n="close" /></button>
        </div>

        <div className={"sh-body" + (navDir === "in" ? " sh-enter-in" : navDir === "back" ? " sh-enter-back" : "")} key={screen}>
          {screen === "privacy" && (
            <>
              <p className="sh-note">When your account is private, only people you approve can see your posts, clips and story. They won&apos;t see your content until you accept their follow request.</p>
              <div className="sh-tabs">
                <GlassTabs<"public" | "private">
                  aria-label="Profile privacy"
                  size="lg"
                  value={me.isPrivate ? "private" : "public"}
                  onValueChange={(v) => void setPrivate(v === "private")}
                  options={[
                    { value: "public", label: "Public" },
                    { value: "private", label: "Private" },
                  ]}
                />
              </div>
              <div className="sh-card">
                <div className="sh-row static">
                  <span className="sh-ic"><Icon n={me.isPrivate ? "lock" : "globe"} /></span>
                  <div className="sh-tx">
                    <b>{me.isPrivate ? "Your account is private" : "Your account is public"}</b>
                    <small>{me.isPrivate ? "Only approved followers can see your posts." : "Anyone on Pinclips can see your posts and clips."}</small>
                  </div>
                </div>
              </div>
            </>
          )}

          {screen === "storyPrivacy" && (
            <>
              <p className="sh-note">Choose who can see your story. Close Friends only shows your story to the people on your Close Friends list.</p>
              <div className="sh-tabs">
                <GlassTabs<"everyone" | "close_friends">
                  aria-label="Story audience"
                  size="lg"
                  value={settings.storyAudience === "close_friends" ? "close_friends" : "everyone"}
                  onValueChange={(v) => void patchSettings({ storyAudience: v })}
                  options={[
                    { value: "everyone", label: "Everyone" },
                    { value: "close_friends", label: "Close Friends" },
                  ]}
                />
              </div>
              <div className="sh-card" style={{ marginTop: 14 }}>
                <button type="button" className="sh-row" onClick={() => pushScreen("closeFriends")}>
                  <span className="sh-ic"><Icon n="star" /></span>
                  <div className="sh-tx"><b>Close Friends list</b><small>{summary?.closeFriends ?? 0} people</small></div>
                  <Icon n="chevron-right" className="sh-chev" />
                </button>
              </div>
            </>
          )}

          {screen === "closeFriends" && (
            <>
              <p className="sh-note">People on this list can see your Close Friends story. Choose &ldquo;Close Friends&rdquo; as the audience in Story privacy.</p>
              <div className="sh-sec">Close Friends ({cf?.length ?? 0})</div>
              <div className="sh-card">
                {!cf ? <Spinner /> : cf.length === 0 ? <p className="sh-empty">No one yet — add people from your followers below.</p> : cf.map((u) => (
                  <div key={u.id} className="sh-user">
                    <Avatar u={u} size={40} />
                    <div className="sh-tx"><b>{u.username}</b><small>{u.name}</small></div>
                    <button className="btn sm" onClick={() => toggleCloseFriend(u, false)}>Remove</button>
                  </div>
                ))}
              </div>
              <div className="sh-sec">Add from followers</div>
              <div className="sh-card">
                {!availableCf.length ? <p className="sh-empty">No more followers to add.</p> : availableCf.map((u) => (
                  <div key={u.id} className="sh-user">
                    <Avatar u={u} size={40} />
                    <div className="sh-tx"><b>{u.username}</b><small>{u.name}</small></div>
                    <button className="btn sm lime" onClick={() => toggleCloseFriend(u, true)}>Add</button>
                  </div>
                ))}
              </div>
            </>
          )}

          {screen === "blocked" && (
            <>
              <p className="sh-note">Blocked accounts can&apos;t see your profile, find you in search, or message you.</p>
              <div className="sh-card">
                {!blockedList ? <Spinner /> : blockedList.length === 0 ? <p className="sh-empty">You haven&apos;t blocked anyone.</p> : blockedList.map((u) => (
                  <div key={u.id} className="sh-user">
                    <Avatar u={u} size={40} />
                    <div className="sh-tx"><b>{u.username}</b><small>{u.name}</small></div>
                    <button className="btn sm" onClick={() => unblock(u)}>Unblock</button>
                  </div>
                ))}
              </div>
            </>
          )}

          {screen === "replies" && (
            <div className="sh-card">
              {switchRow("chat", "Allow story replies", "When off, nobody can reply to your story from the viewer.", settings.allowStoryReplies !== false, "allowStoryReplies", "replies")}
            </div>
          )}

          {screen === "tags" && (
            <div className="sh-card">
              {switchRow("at", "Allow tags and mentions", "When off, people can't @mention you in posts or comments.", settings.allowTags !== false, "allowTags", "tags")}
            </div>
          )}

          {screen === "comments" && (
            <div className="sh-card">
              {switchRow("comment", "Allow comments", "When off, nobody can comment on your posts or clips.", settings.allowComments !== false, "allowComments", "comments")}
            </div>
          )}

          {screen === "sharing" && (
            <div className="sh-card">
              {switchRow("send", "Allow sharing and reuse", "When off, people can't share your posts in messages.", settings.allowSharing !== false, "allowSharing", "sharing")}
            </div>
          )}

          {screen === "notifications" && (
            <>
              <p className="sh-note">Pick which activity sends you a notification. They still show up in Activity.</p>
              <div className="sh-card">
                {switchRow("heart", "Likes and comment likes", "Likes on your posts and comments.", settings.notifyLikes !== false, "notifyLikes", "nl")}
                {switchRow("comment", "Comments, replies and mentions", "Comments and replies on your posts, and @mentions.", settings.notifyComments !== false, "notifyComments", "nc")}
                {switchRow("users", "New followers", "Follows and follow requests.", settings.notifyFollows !== false, "notifyFollows", "nf")}
                {switchRow("sparkles", "Story likes", "When someone likes your story.", settings.notifyStoryLikes !== false, "notifyStoryLikes", "ns")}
              </div>
            </>
          )}

          {screen === "time" && (
            <>
              <p className="sh-note">Set a daily limit for Pinclips. When you reach it, you&apos;ll get a gentle reminder to take a break.</p>
              <div className="sh-tabs">
                <GlassTabs<string>
                  aria-label="Daily time limit"
                  size="lg"
                  value={limit}
                  onValueChange={(v) => setTimeLimit(v)}
                  options={limitOptions()}
                />
              </div>
              <div className="sh-card" style={{ marginTop: 14 }}>
                <div className="sh-row static">
                  <span className="sh-ic"><Icon n="clock" /></span>
                  <div className="sh-tx">
                    <b>Time spent today</b>
                    <small>{spent < 60000 ? "Less than a minute" : `${Math.floor(spent / 60000)} min`} · limit {limit === "0" ? "off" : `${limit} min`}</small>
                  </div>
                </div>
              </div>
            </>
          )}

          {screen === "favorites" && (
            <>
              <p className="sh-note">Favorites are shown first in your story tray, and their posts appear in your Favorites feed.</p>
              <div className="sh-sec">Your favorites ({favs?.length ?? 0})</div>
              <div className="sh-card">
                {!favs ? <Spinner /> : favs.length === 0 ? <p className="sh-empty">Star people below to add them to Favorites.</p> : favs.map((u) => (
                  <div key={u.id} className="sh-user">
                    <Avatar u={u} size={40} />
                    <div className="sh-tx"><b>{u.username}</b><small>{u.name}</small></div>
                    <button className="btn sm" onClick={() => toggleFavorite(u, false)}>Remove</button>
                  </div>
                ))}
              </div>
              <div className="sh-sec">People you follow</div>
              <div className="sh-card">
                {!following ? <Spinner /> : following.length === 0 ? <p className="sh-empty">Follow some people first.</p> : following.map((u) => {
                  const on = !!favs?.some((f) => f.id === u.id);
                  return (
                    <div key={u.id} className="sh-user">
                      <Avatar u={u} size={40} />
                      <div className="sh-tx"><b>{u.username}</b><small>{u.name}</small></div>
                      <button className={"btn sm" + (on ? " lime" : "")} onClick={() => toggleFavorite(u, !on)}>
                        {on ? "★ Favorited" : "☆ Favorite"}
                      </button>
                    </div>
                  );
                })}
              </div>
              <div className="sh-sec">Favorites feed</div>
              {!favFeed ? <Spinner /> : favFeed.length === 0 ? <p className="sh-empty">Add favorites to see their newest posts here.</p> : <PostGrid items={favFeed.slice(0, 9)} />}
            </>
          )}

          {screen === "muted" && (
            <>
              <p className="sh-note">Muted accounts&apos; posts and stories won&apos;t show in your feed, explore or story tray. They won&apos;t know they&apos;re muted.</p>
              <div className="sh-sec">Muted ({mutedList?.length ?? 0})</div>
              <div className="sh-card">
                {!mutedList ? <Spinner /> : mutedList.length === 0 ? <p className="sh-empty">You haven&apos;t muted anyone.</p> : mutedList.map((u) => (
                  <div key={u.id} className="sh-user">
                    <Avatar u={u} size={40} />
                    <div className="sh-tx"><b>{u.username}</b><small>{u.name}</small></div>
                    <button className="btn sm" onClick={() => toggleMute(u, false)}>Unmute</button>
                  </div>
                ))}
              </div>
              <div className="sh-sec">People you follow</div>
              <div className="sh-card">
                {!following ? <Spinner /> : following.length === 0 ? <p className="sh-empty">Follow some people first.</p> : following.map((u) => {
                  const on = !!mutedList?.some((m) => m.id === u.id);
                  return (
                    <div key={u.id} className="sh-user">
                      <Avatar u={u} size={40} />
                      <div className="sh-tx"><b>{u.username}</b><small>{u.name}</small></div>
                      <button className={"btn sm" + (on ? " red" : "")} onClick={() => toggleMute(u, !on)}>
                        {on ? "Muted" : "Mute"}
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {screen === "contentPrefs" && (
            <>
              <p className="sh-note">Words you add here are hidden from your feed, explore and clips. Posts containing them simply won&apos;t appear.</p>
              <div className="sh-word-row">
                <input className="inp" placeholder="Add a word or phrase…" value={word} maxLength={30} onChange={(e) => setWord(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void addWord(); } }} />
                <button className="btn lime" disabled={word.trim().length < 2} onClick={() => void addWord()}>Add</button>
              </div>
              <div className="sh-card" style={{ marginTop: 12 }}>
                {(settings.mutedWords ?? []).length === 0 ? <p className="sh-empty">No hidden words yet.</p> : (settings.mutedWords ?? []).map((w) => (
                  <div key={w} className="sh-user">
                    <span className="sh-ic"><Icon n="eye-off" /></span>
                    <div className="sh-tx"><b>{w}</b></div>
                    <button className="btn sm" onClick={() => void removeWord(w)} aria-label={`Remove ${w}`}><Icon n="x" size={13} /></button>
                  </div>
                ))}
              </div>
            </>
          )}

          {screen === "saved" && (
            <>
              <div className="sh-tabs">
                <GlassTabs<string>
                  aria-label="Saved content"
                  size="lg"
                  value={savedTab}
                  onValueChange={(value) => setSavedTab(value as "reels" | "audio")}
                  options={[
                    { value: "reels", label: "Clips" },
                    { value: "audio", label: "Audio" },
                  ]}
                />
              </div>
              {savedTab === "reels" ? (
                !saved ? <Spinner /> : saved.length === 0
                  ? <p className="sh-empty">Your saved Clips will appear here.</p>
                  : <PostGrid items={saved} />
              ) : (
                !savedAudios ? <Spinner /> : savedAudios.length === 0
                  ? <p className="sh-empty">Your saved audio will appear here.</p>
                  : <div className="sh-card">
                      {savedAudios.map((audio) => (
                        <div className="sh-user" key={audio.audioKey}>
                          <Link href={"/audio/" + encodeURIComponent(audio.audioKey)} className="saved-audio-link">
                            <Avatar u={{ username: audio.username, name: audio.name, avatarUrl: audio.avatarUrl }} size={42} />
                            <div className="sh-tx">
                              <b>{audio.title}</b>
                              <small>{audio.count} {audio.count === 1 ? "clip" : "clips"} using this audio</small>
                            </div>
                          </Link>
                          <button
                            className="btn sm"
                            type="button"
                            aria-label={"Remove " + audio.title + " from saved audio"}
                            onClick={async () => {
                              const previous = savedAudios;
                              setSavedAudios((current) => (current ?? []).filter((item) => item.audioKey !== audio.audioKey));
                              try {
                                await api("/audio/" + encodeURIComponent(audio.audioKey) + "/save", { body: { on: false } });
                                toast("Audio removed from Saved");
                                window.dispatchEvent(new Event("gs:summary"));
                                loadSummary();
                              } catch (error) {
                                setSavedAudios(previous);
                                toast((error as Error).message);
                              }
                            }}
                          >
                            <Icon n="bookmark-minus" size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
              )}
            </>
          )}

          {screen === "archive" && (
            <>
              <p className="sh-note">Your stories stay here even after they expire. Add them to a highlight from your profile.</p>
              {!archive ? <Spinner /> : archive.length === 0 ? <p className="sh-empty">No archived stories yet.</p> : (
                <div className="sh-arch">
                  {archive.map((s) => (
                    <div key={s.id} className="gt sh-arch-item" style={s.type === "text" ? { background: s.bg || "var(--lime)" } : undefined}>
                      {s.type === "image" && /* eslint-disable-next-line @next/next/no-img-element */ <img src={s.url} alt="" loading="lazy" />}
                      {s.type === "video" && <video src={s.url + "#t=0.5"} muted playsInline preload="metadata" />}
                      {s.type === "text" && <span className="sh-arch-text">{s.text.slice(0, 60)}</span>}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {screen === "archiveDownload" && (
            <>
              <div className="sh-card">
                <div className="sh-row static">
                  <span className="sh-ic"><Icon n="archive" /></span>
                  <div className="sh-tx"><b>Story archive</b><small>{summary?.archived ?? 0} stories saved</small></div>
                  <button className="btn sm" onClick={() => pushScreen("archive")}>Open</button>
                </div>
              </div>
              <div className="sh-card" style={{ marginTop: 12 }}>
                <div className="sh-row static">
                  <span className="sh-ic"><Icon n="download" /></span>
                  <div className="sh-tx"><b>Download your data</b><small>Profile, posts, stories, comments and connections as a JSON file.</small></div>
                </div>
                <div style={{ padding: "0 14px 14px" }}>
                  <GlassButton className="sh-glass-btn" onClick={() => void downloadData()}>
                    {exportBusy ? "Preparing…" : "Download data"}
                  </GlassButton>
                </div>
              </div>
            </>
          )}

          {screen === "device" && (
            <>
              <p className="sh-note">Browser notifications alert you about new messages and activity when Pinclips isn&apos;t the active tab.</p>
              <div className="sh-card">
                <div className="sh-row static">
                  <span className="sh-ic"><Icon n="bell" /></span>
                  <div className="sh-tx">
                    <b>Notifications</b>
                    <small>{pushReady ? "Web Push enabled on this device" : perm === "granted" ? "Permission granted · push setup needed" : perm === "denied" ? "Blocked in browser site settings" : perm === "unsupported" ? "Not supported in this browser" : "Not enabled yet"}</small>
                  </div>
                  {pushReady ? (
                    <GlassButton className="sh-glass-btn" onClick={() => void disableNotifications()}>Disable</GlassButton>
                  ) : perm !== "unsupported" && perm !== "denied" && (
                    <GlassButton className="sh-glass-btn" onClick={() => void enableNotifications()}>Enable</GlassButton>
                  )}
                </div>
              </div>
            </>
          )}

          {screen === "accessibility" && (
            <div className="sh-card">
              {switchRow("accessibility", "Calm mode", "Reduce animations across the app to save battery and limit motion.", calm, setCalmMode, "calm")}
            </div>
          )}

          {screen === "dataUsage" && (
            <div className="sh-card">
              {switchRow("signal", "Data saver", "Load clips and videos only as you watch them, without preloading the next one.", dataSaver, setDataSaverMode, "saver")}
            </div>
          )}

          {screen === "follow" && (
            <>
              <div className="sh-card">
                <div className="sh-row static">
                  <span className="sh-ic"><Icon n="user-plus" /></span>
                  <div className="sh-tx"><b>Invite friends</b><small>Share your profile link with friends.</small></div>
                  <button className="btn sm" onClick={() => void copyProfileLink()}>Copy link</button>
                </div>
              </div>
              <div className="sh-sec">Suggested accounts</div>
              <div className="sh-card">
                {!suggested ? <Spinner /> : suggested.length === 0 ? <p className="sh-empty">No suggestions right now.</p> : suggested.map((u) => (
                  <div key={u.id} className="sh-user">
                    <Avatar u={u} size={40} />
                    <div className="sh-tx"><b>{u.username}</b><small>{u.name}</small></div>
                    <FollowBtn username={u.username} rel={u.rel ?? "none"} />
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

      </div>
    </div>
  );
}
