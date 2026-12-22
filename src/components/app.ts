"use client";
import { createContext, useContext } from "react";
import type { Counts, MeDTO, PostDTO, StoryGroup } from "@/lib/types";

export type SettingsSummary = {
  closeFriends: number;
  blocked: number;
  muted: number;
  favorites: number;
  saved: number;
  archived: number;
  requests: number;
  notifications?: number;
  highlights?: number;
};

type SummaryPatch = Partial<SettingsSummary> | ((current: SettingsSummary | null) => Partial<SettingsSummary>);

export type AudioSelection = { label: string; url: string; sourcePostId?: number };
export type AudioShareSelection = { key: string; title: string; thumbnailUrl: string | null };

export type App = {
  me: MeDTO;
  patchMe: (m: Partial<MeDTO>) => void;
  counts: Counts;
  summary: SettingsSummary | null;
  patchSummary: (patch: SummaryPatch) => void;
  refreshSummary: () => void;
  chatSearch: string;
  setChatSearch: (value: string) => void;
  refreshCounts: () => void;
  toast: (m: string) => void;
  openPost: (id: number, mode?: "comments" | "post" | "clip-comments") => void;
  openReel: (posts: PostDTO[], index: number) => void;
  openCreate: (tab?: "post" | "vibe" | "clip", audio?: AudioSelection) => void;
  openStories: (groups: StoryGroup[], start: number, highlightId?: number, storyId?: number) => void;
  openUsers: (title: string, url: string) => void;
  share: (postId: number) => void;
  shareAudio: (audio: AudioShareSelection) => void;
  muted: boolean;
  toggleMute: () => void;
  openSettings: (screen?: string) => void;
  hubOpen: boolean;
};

export const AppCtx = createContext<App | null>(null);

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp outside provider");
  return c;
}
