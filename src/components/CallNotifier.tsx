"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { Avatar, Icon } from "./ui";

type Invite = { id: number; mode: "audio" | "video"; userId: number; username: string; name: string; avatarUrl: string | null };

export default function CallNotifier() {
  const router = useRouter();
  const [invite, setInvite] = useState<Invite | null>(null);
  const seen = useRef(new Set<number>());
  const current = useRef<number | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    let alive = true;
    const poll = async () => {
      if (!alive || document.hidden || busy.current) return;
      busy.current = true;
      try {
        const data = await api<{ items: Invite[] }>("/calls/incoming");
        if (!alive) return;
        const next = data.items[0] ?? null;
        if (!next) {
          current.current = null;
          setInvite(null);
        } else if (!seen.current.has(next.id) && !document.querySelector(".call-overlay")) {
          seen.current.add(next.id);
          current.current = next.id;
          setInvite(next);
        } else if (current.current && !data.items.some((item) => item.id === current.current)) {
          current.current = null;
          setInvite(null);
        }
      } catch {
        // Do not interrupt the page when a short background poll fails.
      } finally {
        busy.current = false;
      }
    };
    void poll();
    const timer = window.setInterval(poll, 1800);
    const onVisible = () => { if (!document.hidden) void poll(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  if (!invite) return null;
  return (
    <div className="call-invite" role="status">
      <Avatar u={invite} size={42} />
      <div className="call-invite-copy">
        <b>{invite.name || invite.username}</b>
        <small>Incoming {invite.mode === "video" ? "video" : "voice"} call</small>
      </div>
      <button type="button" className="call-accept" onClick={() => { setInvite(null); router.push("/messages?u=" + encodeURIComponent(invite.username)); }}>Open</button>
      <button type="button" className="call-invite-close" aria-label="Dismiss call notification" onClick={() => { current.current = null; setInvite(null); }}><Icon n="close" /></button>
    </div>
  );
}
