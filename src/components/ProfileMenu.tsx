"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { useBackLayer } from "@/lib/backStack";
import { useApp } from "./app";
import { Icon, Modal } from "./ui";

type Summary = {
  closeFriends: number;
  blocked: number;
  muted: number;
  favorites: number;
  saved: number;
  archived: number;
  requests: number;
};

const MENU_WIDTH = 352;

export default function ProfileMenu() {
  const { me, patchMe, toast, openSettings } = useApp();
  const router = useRouter();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; width: number; maxHeight: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
  }, []);

  const loadSummary = useCallback(() => {
    api<Summary>("/settings/summary").then(setSummary).catch(() => {});
  }, []);

  useBackLayer(open, () => setOpen(false));

  const place = useCallback(() => {
    const button = buttonRef.current;
    if (!button) return;
    const rect = button.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const width = Math.min(viewportWidth - 20, MENU_WIDTH);
    const left = Math.max(10, Math.min(rect.right - width, viewportWidth - width - 10));
    const top = Math.max(10, Math.min(rect.bottom + 8, viewportHeight - 160));
    setPos({ top, left, width, maxHeight: Math.max(180, viewportHeight - top - 14) });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    place();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadSummary();
  }, [open, place, loadSummary]);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (buttonRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      // A settings screen opened from this menu keeps the menu underneath: leave it open
      // so a single back returns to the menu instead of closing everything.
      if (document.querySelector(".hub-ov")) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.querySelector(".hub-ov")) return;
      setOpen(false);
    };
    const onResize = () => place();
    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    root.classList.add("overlay-open");
    return () => root.classList.remove("overlay-open");
  }, [open]);

  const toggleHideLikes = async (v: boolean) => {
    patchMe({ hideLikes: v });
    try {
      const d = await api<{ me: typeof me }>("/me", { method: "PATCH", body: { hideLikes: v } });
      patchMe(d.me);
      toast(v ? "Like counts are now hidden" : "Like counts are now visible");
    } catch (e) {
      patchMe({ hideLikes: !v });
      toast((e as Error).message);
    }
  };

  const logout = async () => {
    setLogoutOpen(false);
    try {
      await api("/auth/logout", { body: {} });
    } catch {}
    window.location.href = "/login";
  };

  const choose = (action: () => void, keepOpen = false) => {
    if (!keepOpen) setOpen(false);
    action();
  };

  const rowCls = "pm-row";

  const menu =
    open && pos && mounted
      ? createPortal(
          <div
            ref={menuRef}
            className="pm-menu"
            role="menu"
            aria-label="Profile menu"
            style={{ top: pos.top, left: pos.left, width: pos.width, maxHeight: pos.maxHeight }}
          >
            <div className="pm-scroll">
              <button type="button" role="menuitem" className={rowCls} onClick={() => choose(() => openSettings("follow"), true)}>
                <Icon n="user-plus" /> Follow and invite friends
              </button>

              <div className="pm-group-label">Who can see your content</div>
              <button type="button" role="menuitem" className={rowCls} onClick={() => choose(() => openSettings("privacy"), true)}>
                <Icon n="lock" /> Profile privacy
                <span className="pm-val">{me.isPrivate ? "Private" : "Public"}</span>
              </button>
              <button type="button" role="menuitem" className={rowCls} onClick={() => choose(() => openSettings("closeFriends"), true)}>
                <Icon n="star" /> Close Friends
                <span className="pm-val">{summary?.closeFriends ?? 0}</span>
              </button>
              <button type="button" role="menuitem" className={rowCls} onClick={() => choose(() => openSettings("blocked"), true)}>
                <Icon n="block" /> Blocked
                <span className="pm-val">{summary?.blocked ?? 0}</span>
              </button>
              <button type="button" role="menuitem" className={rowCls} onClick={() => choose(() => openSettings("storyPrivacy"), true)}>
                <Icon n="eye-off" /> Story privacy
              </button>

              <div className="pm-group-label">How others can interact with you</div>
              <button type="button" role="menuitem" className={rowCls} onClick={() => choose(() => openSettings("replies"), true)}>
                <Icon n="chat" /> Messages and story replies
              </button>
              <button type="button" role="menuitem" className={rowCls} onClick={() => choose(() => openSettings("tags"), true)}>
                <Icon n="at" /> Tags and mentions
              </button>
              <button type="button" role="menuitem" className={rowCls} onClick={() => choose(() => openSettings("comments"), true)}>
                <Icon n="comment" /> Comments
              </button>
              <button type="button" role="menuitem" className={rowCls} onClick={() => choose(() => openSettings("sharing"), true)}>
                <Icon n="send" /> Sharing and reuse
              </button>

              <div className="pm-group-label">How you use Pixora</div>
              <button type="button" role="menuitem" className={rowCls} onClick={() => choose(() => openSettings("saved"), true)}>
                <Icon n="bookmark" /> Saved
                <span className="pm-val">{summary?.saved ?? 0}</span>
              </button>
              <button type="button" role="menuitem" className={rowCls} onClick={() => choose(() => openSettings("archive"), true)}>
                <Icon n="archive" /> Archive
                <span className="pm-val">{summary?.archived ?? 0}</span>
              </button>
              <button type="button" role="menuitem" className={rowCls} onClick={() => choose(() => window.setTimeout(() => router.push("/activity"), 50))}>
                <Icon n="chart" /> Your activity
              </button>
              <button type="button" role="menuitem" className={rowCls} onClick={() => choose(() => openSettings("notifications"), true)}>
                <Icon n="bell" /> Notifications
              </button>
              <button type="button" role="menuitem" className={rowCls} onClick={() => choose(() => openSettings("time"), true)}>
                <Icon n="clock" /> Time management
              </button>

              <div className="pm-group-label">What you see</div>
              <button type="button" role="menuitem" className={rowCls} onClick={() => choose(() => openSettings("favorites"), true)}>
                <Icon n="star" /> Favorites
                <span className="pm-val">{summary?.favorites ?? 0}</span>
              </button>
              <button type="button" role="menuitem" className={rowCls} onClick={() => choose(() => openSettings("muted"), true)}>
                <Icon n="mute" /> Muted
                <span className="pm-val">{summary?.muted ?? 0}</span>
              </button>
              <button type="button" role="menuitem" className={rowCls} onClick={() => choose(() => openSettings("contentPrefs"), true)}>
                <Icon n="sliders" /> Content preferences
              </button>
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={me.hideLikes}
                className={rowCls}
                onClick={() => void toggleHideLikes(!me.hideLikes)}
              >
                <Icon n="heart-off" /> Hide like and share counts
                <span className={"pm-check" + (me.hideLikes ? " on" : "")}>{me.hideLikes && <Icon n="check" size={12} />}</span>
              </button>

              <div className="pm-group-label">Your app and media</div>
              <button type="button" role="menuitem" className={rowCls} onClick={() => choose(() => openSettings("device"), true)}>
                <Icon n="phone" /> Device permissions
              </button>
              <button type="button" role="menuitem" className={rowCls} onClick={() => choose(() => openSettings("archiveDownload"), true)}>
                <Icon n="download" /> Archiving and downloading
              </button>
              <button type="button" role="menuitem" className={rowCls} onClick={() => choose(() => openSettings("accessibility"), true)}>
                <Icon n="accessibility" /> Accessibility
              </button>
              <button type="button" role="menuitem" className={rowCls} onClick={() => choose(() => openSettings("dataUsage"), true)}>
                <Icon n="signal" /> Data usage and media quality
              </button>

              <div className="pm-sep" />
              <button type="button" role="menuitem" className={rowCls} onClick={() => choose(() => window.setTimeout(() => router.push("/settings"), 50))}>
                <Icon n="settings" /> Settings and privacy
              </button>
              <button type="button" role="menuitem" className={rowCls + " danger"} onClick={() => choose(() => setLogoutOpen(true))}>
                <Icon n="logout" /> Log out
              </button>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label="Profile menu"
        aria-haspopup="menu"
        aria-expanded={open}
        className="ib profile-menu-trigger"
        onClick={() => setOpen((value) => !value)}
      >
        <Icon n="menu" />
      </button>
      {menu}
      {logoutOpen && (
        <Modal onClose={() => setLogoutOpen(false)} title="Log out of Pixora?" width={380}>
          <div className="mb">
            <p className="sub" style={{ marginBottom: 16 }}>You&apos;ll need to log in again to see your feed, clips and messages.</p>
            <div className="row" style={{ justifyContent: "flex-end", gap: 8 }}>
              <button className="btn" onClick={() => setLogoutOpen(false)}>Cancel</button>
              <button className="btn lime" onClick={() => void logout()}>Log out</button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
