"use client";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { useApp } from "./app";
import { Icon } from "./ui";
import {
  GlassMenu,
  GlassMenuCheckboxItem,
  GlassMenuContent,
  GlassMenuGroup,
  GlassMenuItem,
  GlassMenuLabel,
  GlassMenuSeparator,
  GlassMenuTrigger,
} from "./liquid-glass/glass-menu";
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from "./liquid-glass/glass-dialog";

type Summary = {
  closeFriends: number;
  blocked: number;
  muted: number;
  favorites: number;
  saved: number;
  archived: number;
  requests: number;
};

export default function ProfileMenu() {
  const { me, patchMe, toast, openSettings } = useApp();
  const router = useRouter();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [open, setOpen] = useState(false);

  const loadSummary = useCallback(() => {
    api<Summary>("/settings/summary").then(setSummary).catch(() => {});
  }, []);

  useEffect(() => {
    if (open) loadSummary();
  }, [open, loadSummary]);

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

  const go = (path: string) => {
    router.push(path);
  };

  const rowCls = "sh-menu-row";

  return (
    <>
      <GlassMenu
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) loadSummary();
        }}
      >
        <GlassMenuTrigger aria-label="Profile menu" className="ib profile-menu-trigger !h-10 !w-10 !rounded-2xl !px-0">
          <Icon n="menu" />
        </GlassMenuTrigger>
        <GlassMenuContent side="bottom" align="start" sideOffset={8} collisionPadding={10} className="sh-menu !w-[min(92vw,352px)] !p-1.5 !text-white">
          <div className="sh-menu-scroll">
          <GlassMenuItem className={rowCls} onSelect={() => openSettings("follow")}>
            <Icon n="user-plus" /> Follow and invite friends
          </GlassMenuItem>

          <GlassMenuGroup>
            <GlassMenuLabel className="sh-menu-label">Who can see your content</GlassMenuLabel>
            <GlassMenuItem className={rowCls} onSelect={() => openSettings("privacy")}>
              <Icon n="lock" /> Profile privacy
              <span className="sh-menu-val">{me.isPrivate ? "Private" : "Public"}</span>
            </GlassMenuItem>
            <GlassMenuItem className={rowCls} onSelect={() => openSettings("closeFriends")}>
              <Icon n="star" /> Close Friends
              <span className="sh-menu-val">{summary?.closeFriends ?? 0}</span>
            </GlassMenuItem>
            <GlassMenuItem className={rowCls} onSelect={() => openSettings("blocked")}>
              <Icon n="block" /> Blocked
              <span className="sh-menu-val">{summary?.blocked ?? 0}</span>
            </GlassMenuItem>
            <GlassMenuItem className={rowCls} onSelect={() => openSettings("storyPrivacy")}>
              <Icon n="eye-off" /> Story privacy
            </GlassMenuItem>
          </GlassMenuGroup>

          <GlassMenuGroup>
            <GlassMenuLabel className="sh-menu-label">How others can interact with you</GlassMenuLabel>
            <GlassMenuItem className={rowCls} onSelect={() => openSettings("replies")}>
              <Icon n="chat" /> Messages and story replies
            </GlassMenuItem>
            <GlassMenuItem className={rowCls} onSelect={() => openSettings("tags")}>
              <Icon n="at" /> Tags and mentions
            </GlassMenuItem>
            <GlassMenuItem className={rowCls} onSelect={() => openSettings("comments")}>
              <Icon n="comment" /> Comments
            </GlassMenuItem>
            <GlassMenuItem className={rowCls} onSelect={() => openSettings("sharing")}>
              <Icon n="send" /> Sharing and reuse
            </GlassMenuItem>
          </GlassMenuGroup>

          <GlassMenuGroup>
            <GlassMenuLabel className="sh-menu-label">How you use Pixora</GlassMenuLabel>
            <GlassMenuItem className={rowCls} onSelect={() => openSettings("saved")}>
              <Icon n="bookmark" /> Saved
              <span className="sh-menu-val">{summary?.saved ?? 0}</span>
            </GlassMenuItem>
            <GlassMenuItem className={rowCls} onSelect={() => openSettings("archive")}>
              <Icon n="archive" /> Archive
              <span className="sh-menu-val">{summary?.archived ?? 0}</span>
            </GlassMenuItem>
            <GlassMenuItem className={rowCls} onSelect={() => go("/activity")}>
              <Icon n="chart" /> Your activity
            </GlassMenuItem>
            <GlassMenuItem className={rowCls} onSelect={() => openSettings("notifications")}>
              <Icon n="bell" /> Notifications
            </GlassMenuItem>
            <GlassMenuItem className={rowCls} onSelect={() => openSettings("time")}>
              <Icon n="clock" /> Time management
            </GlassMenuItem>
          </GlassMenuGroup>

          <GlassMenuGroup>
            <GlassMenuLabel className="sh-menu-label">What you see</GlassMenuLabel>
            <GlassMenuItem className={rowCls} onSelect={() => openSettings("favorites")}>
              <Icon n="star" /> Favorites
              <span className="sh-menu-val">{summary?.favorites ?? 0}</span>
            </GlassMenuItem>
            <GlassMenuItem className={rowCls} onSelect={() => openSettings("muted")}>
              <Icon n="mute" /> Muted
              <span className="sh-menu-val">{summary?.muted ?? 0}</span>
            </GlassMenuItem>
            <GlassMenuItem className={rowCls} onSelect={() => openSettings("contentPrefs")}>
              <Icon n="sliders" /> Content preferences
            </GlassMenuItem>
            <GlassMenuCheckboxItem
              className={rowCls}
              value="hide-likes"
              checked={me.hideLikes}
              onCheckedChange={(checked) => void toggleHideLikes(checked === true)}
            >
              <Icon n="heart-off" /> Hide like and share counts
            </GlassMenuCheckboxItem>
          </GlassMenuGroup>

          <GlassMenuGroup>
            <GlassMenuLabel className="sh-menu-label">Your app and media</GlassMenuLabel>
            <GlassMenuItem className={rowCls} onSelect={() => openSettings("device")}>
              <Icon n="phone" /> Device permissions
            </GlassMenuItem>
            <GlassMenuItem className={rowCls} onSelect={() => openSettings("archiveDownload")}>
              <Icon n="download" /> Archiving and downloading
            </GlassMenuItem>
            <GlassMenuItem className={rowCls} onSelect={() => openSettings("accessibility")}>
              <Icon n="accessibility" /> Accessibility
            </GlassMenuItem>
            <GlassMenuItem className={rowCls} onSelect={() => openSettings("dataUsage")}>
              <Icon n="signal" /> Data usage and media quality
            </GlassMenuItem>
          </GlassMenuGroup>

          <GlassMenuSeparator />
          <GlassMenuItem className={rowCls} onSelect={() => go("/settings")}>
            <Icon n="settings" /> Settings and privacy
          </GlassMenuItem>
          <GlassMenuItem className={rowCls} destructive onSelect={() => setLogoutOpen(true)}>
            <Icon n="logout" /> Log out
          </GlassMenuItem>
          </div>
        </GlassMenuContent>
      </GlassMenu>

      {typeof document !== "undefined" && createPortal(
        <GlassDialog open={logoutOpen} onOpenChange={(next) => setLogoutOpen(next)}>
          <GlassDialogContent>
            <GlassDialogTitle>Log out of Pixora?</GlassDialogTitle>
            <GlassDialogDescription>You&apos;ll need to log in again to see your feed, clips and messages.</GlassDialogDescription>
            <GlassDialogFooter>
              <GlassDialogClose>Cancel</GlassDialogClose>
              <GlassDialogClose variant="solid" onClick={() => void logout()}>Log out</GlassDialogClose>
            </GlassDialogFooter>
          </GlassDialogContent>
        </GlassDialog>,
        document.body,
      )}
    </>
  );
}
