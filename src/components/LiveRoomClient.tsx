"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { useApp } from "@/components/app";
import { Avatar, Icon, Spinner } from "@/components/ui";

type Room = { id: number; hostId: number; title: string; status: string; createdAt: string; username: string; name: string; avatarUrl: string | null; verified: boolean };
type Signal = { id: number; senderId: number; recipientId: number; kind: "offer" | "answer" | "ice"; payload: any };

export default function LiveRoomClient({ roomId }: { roomId: number }) {
  const { me, toast } = useApp();
  const [room, setRoom] = useState<Room | null>(null);
  const [status, setStatus] = useState<"loading" | "joining" | "live" | "ended" | "error">("loading");
  const [error, setError] = useState("");
  const remote = useRef<HTMLVideoElement>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const pendingIce = useRef<RTCIceCandidateInit[]>([]);
  const lastSignal = useRef(0);
  const pollBusy = useRef(false);

  const send = useCallback(async (kind: Signal["kind"], payload: unknown) => {
    if (!room) return;
    await api("/live/" + room.id + "/signals", { body: { recipientId: room.hostId, kind, payload } });
  }, [room]);

  useEffect(() => {
    let alive = true;
    api<{ room: Room }>("/live/" + roomId)
      .then((result) => {
        if (!alive) return;
        setRoom(result.room);
        if (result.room.status !== "live") setStatus("ended");
      })
      .catch((e) => {
        if (alive) { setError((e as Error).message); setStatus("error"); }
      });
    return () => { alive = false; };
  }, [roomId]);

  useEffect(() => {
    if (!room || room.status !== "live") return;
    let alive = true;
    let localPc: RTCPeerConnection | null = null;
    const join = async () => {
      setStatus("joining");
      try {
        const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
        localPc = pc;
        pcRef.current = pc;
        pc.addTransceiver("video", { direction: "recvonly" });
        pc.addTransceiver("audio", { direction: "recvonly" });
        pc.ontrack = (event) => {
          const stream = event.streams[0] ?? new MediaStream([event.track]);
          streamRef.current = stream;
          if (remote.current) remote.current.srcObject = stream;
          setStatus("live");
        };
        pc.onicecandidate = (event) => {
          if (event.candidate) void send("ice", event.candidate.toJSON()).catch(() => {});
        };
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await send("offer", offer);
        lastSignal.current = 0;
        if (alive) setStatus("live");
      } catch (e) {
        if (alive) { setError((e as Error).message); setStatus("error"); }
      }
    };
    void join();
    return () => {
      alive = false;
      localPc?.close();
      if (pcRef.current === localPc) pcRef.current = null;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, [room, send]);

  useEffect(() => {
    if (!room || status !== "live") return;
    let alive = true;
    const poll = async () => {
      if (!alive || pollBusy.current) return;
      pollBusy.current = true;
      try {
        const result = await api<{ signals: Signal[]; status: string }>("/live/" + room.id + "/signals?after=" + lastSignal.current);
        if (!alive) return;
        if (result.status !== "live") { setStatus("ended"); return; }
        const pc = pcRef.current;
        for (const signal of result.signals) {
          lastSignal.current = Math.max(lastSignal.current, signal.id);
          if (signal.senderId !== room.hostId || !pc) continue;
          if (signal.kind === "answer" && !pc.remoteDescription) {
            await pc.setRemoteDescription(new RTCSessionDescription(signal.payload));
            for (const candidate of pendingIce.current.splice(0)) {
              try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); } catch {}
            }
          } else if (signal.kind === "ice") {
            const candidate = signal.payload as RTCIceCandidateInit;
            if (pc.remoteDescription) {
              try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); } catch {}
            } else pendingIce.current.push(candidate);
          }
        }
      } catch {}
      finally { pollBusy.current = false; }
    };
    void poll();
    const timer = window.setInterval(poll, 1000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [room, status]);

  const leave = () => {
    pcRef.current?.close();
    pcRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    if (remote.current) remote.current.srcObject = null;
    setStatus("ended");
  };

  useEffect(() => () => {
    pcRef.current?.close();
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  if (status === "loading" || !room && status === "joining") return <div className="live-room-loading"><Spinner /></div>;
  return (
    <main className="live-room-page">
      <header className="live-room-header">
        <button className="ib" type="button" onClick={leave} aria-label="Leave live"><Icon n="back" /></button>
        <div><b>{room?.title || "Live"}</b><small>@{room?.username}</small></div>
        <span className="live-pill"><i /> LIVE</span>
      </header>
      <div className="live-room-video">
        <video ref={remote} autoPlay playsInline controls />
        {status === "joining" && <div className="live-room-state"><Spinner /><b>Connecting to live…</b></div>}
        {status === "ended" && <div className="live-room-state"><Icon n="video" size={38} /><b>This live has ended.</b></div>}
        {status === "error" && <div className="live-room-state"><Icon n="alert" size={38} /><b>{error || "Couldn't join the live."}</b></div>}
      </div>
      <div className="live-room-author">
        <Avatar u={{ username: room?.username ?? "user", name: room?.name ?? "", avatarUrl: room?.avatarUrl ?? null }} size={42} />
        <div><b>{room?.name}</b><small>@{room?.username}</small></div>
        <button className="btn" type="button" onClick={leave}>Leave</button>
      </div>
    </main>
  );
}
