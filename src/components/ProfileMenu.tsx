"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { useBackLayer } from "@/lib/backStack";
import { useApp } from "./app";
import { Avatar, Icon, Modal } from "./ui";

/** Full-screen profile menu: frosted blur backdrop, rows cascade in one by one. */
export default function ProfileMenu() {
  const { me, patchMe, toast, openSettings, summary, refreshSummary, hubOpen } = useApp();
  const router = useRouter();
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [mounted, setMounted] = useState(false);
  const closeTimer = useRef(0);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
    return () => window.clearTimeout(closeTimer.current);
  }, []);

  const closingRef = useRef(false);
  const closeMenu = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      closingRef.current = false;
      setOpen(false);
      setClosing(false);
    }, 220);
  }, []);

  useBackLayer(open, () => closeMenu());

  useEffect(() => {
    if (!open) return;
    refreshSummary();
  }, [open, refreshSummary]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.querySelector(".hub-ov")) return;
      closeMenu();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, closeMenu]);

  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    root.classList.add("pm-open");
    root.classList.add("overlay-open");
    return () => {
      root.classList.remove("pm-open");
      root.classList.remove("overlay-open");
    };
  }, [open]);

  const hideLikesSeq = useRef(0);
  const toggleHideLikes = async (v: boolean) => {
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

  const logout = async () => {
    setLogoutOpen(false);
    try {
      await api("/auth/logout", { body: {} });
    } catch {}
    window.location.href = "/login";
  };

  const choose = (action: () => void, keepOpen = false) => {
    if (!keepOpen) closeMenu();
    action();
  };

  const rowCls = "pm-row";

  const menu =
    open && mounted
      ? createPortal(
          <div
            className={"pm-ov" + (closing ? " closing" : "") + (hubOpen ? " under" : "")}
            onMouseDown={(e) => e.target === e.currentTarget && closeMenu()}
          >
            <div className="pm-screen" role="dialog" aria-modal="true" aria-label="Profile menu">
              <div className="pm-head">
                <div className="pm-head-who">
                  <Avatar u={me} size={36} />
                  <div>
                    <b>{me.name}</b>
                    <span>@{me.username}</span>
                  </div>
                </div>
                <button type="button" className="pm-close" aria-label="Close menu" onClick={closeMenu}>
                  <Icon n="close" />
                </button>
              </div>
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

                <div className="pm-group-label">How you use Pinclips</div>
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
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        type="button"
        aria-label="Profile menu"
        aria-haspopup="menu"
        aria-expanded={open && !closing}
        className="ib profile-menu-trigger"
        onClick={() => {
          window.clearTimeout(closeTimer.current);
          setClosing(false);
          setOpen(true);
        }}
      >
        <Icon n="menu" />
      </button>
      {menu}
      {logoutOpen && (
        <Modal onClose={() => setLogoutOpen(false)} title="Log out of Pinclips?" width={380}>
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
