import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import Shell from "@/components/Shell";
import { getViewer } from "@/server/auth";
import { meInfo } from "@/server/q";
import { ensureSeed } from "@/server/seed";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  await ensureSeed();
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  const info = await meInfo(viewer.id);
  return (
    <Shell initialMe={JSON.parse(JSON.stringify(info.me))} initialCounts={info.counts!}>
      {children}
    </Shell>
  );
}
