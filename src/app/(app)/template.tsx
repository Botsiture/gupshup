"use client";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/* re-mounts on every navigation → plays the blur-in page transition */
export default function Template({ children }: { children: ReactNode }) {
  const p = usePathname();
  const full = p === "/clips" || p === "/messages";
  return <div className={"page in" + (full ? " full" : "")}>{children}</div>;
}
