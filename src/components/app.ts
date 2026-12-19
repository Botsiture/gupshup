"use client";
import { createContext, useContext } from "react";
import type { Counts, MeDTO, StoryGroup } from "@/lib/types";

export type App = {
  me: MeDTO;
  patchMe: (m: Partial<MeDTO>) => void;
  counts: Counts;
  chatSearch: string;
  setChatSearch: (value: string) => void;
  refreshCounts: () => void;
  toast: (m: string) => void;
  openPost: (id: number, mode?: "comments" | "post") => void;
  openCreate: (tab?: "post" | "vibe" | "clip") => void;
  openStories: (groups: StoryGroup[], start: number, highlightId?: number, storyId?: number) => void;
  openUsers: (title: string, url: string) => void;
  share: (postId: number) => void;
  muted: boolean;
  toggleMute: () => void;
  openSettings: (screen?: string) => void;
};

export const AppCtx = createContext<App | null>(null);

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp outside provider");
  return c;
}
