"use client";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { peekNav, type NavDir } from "@/lib/navTransition";

/* Re-mounts on every navigation. One entry animation only: the direction marked by the tab
 * link/swipe picks the stretch-and-squash slide, everything else gets a quiet fade-in. */
export default function Template({ children }: { children: ReactNode }) {
  const p = usePathname();
  const full = p === "/clips" || p === "/messages";
  const [dir] = useState<NavDir>(() => peekNav(p));
  const nav = dir === "next" ? " nav-next" : dir === "prev" ? " nav-prev" : "";
  return <div className={"page in" + (full ? " full" : "") + nav}>{children}</div>;
}
