"use client";

export type NavDir = "next" | "prev" | "none";

type Pending = { href: string; dir: NavDir; at: number };
let pending: Pending | null = null;

/** Called right before a tab navigation starts so the new page knows its one entry animation. */
export function markNav(href: string, dir: NavDir) {
  pending = { href, dir, at: Date.now() };
}

/** Read (never clears) the direction for `pathname`; stale entries from older navigations are ignored. */
export function peekNav(pathname: string): NavDir {
  if (!pending) return "none";
  if (Date.now() - pending.at > 1600) {
    pending = null;
    return "none";
  }
  return pending.href === pathname ? pending.dir : "none";
}

/** Main tab bar order (feed, explore, clips, messages, profile); -1 means not a tab bar route. */
export function tabOrder(pathname: string, username?: string): number {
  if (pathname === "/") return 0;
  if (pathname.startsWith("/explore") || pathname.startsWith("/tag")) return 1;
  if (pathname.startsWith("/clips")) return 2;
  if (pathname.startsWith("/messages")) return 3;
  if (username && pathname.toLowerCase().replace(/\/+$/, "") === "/" + username.toLowerCase()) return 4;
  return -1;
}
