"use client";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
export default function Template({ children }: { children: ReactNode }) {
 const p=usePathname();
 const full=p==="/clips"||p==="/messages";
 return <div className={"page"+(full?" full":"")}>{children}</div>;
}
