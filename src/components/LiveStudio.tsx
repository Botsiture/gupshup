"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { useApp } from "./app";
import { Avatar, Icon } from "./ui";

type LiveSignal = { id: number; senderId: number; recipientId: number; kind: "offer" | "answer" | "ice"; payload: any };

export default function LiveStudio({ onClose }: { onClose: () => void }) {
  const { me, toast } = useApp();
  const [title, setTitle] = useState("");
  const [roomId, setRoomId] = useState<number | null>(null);
  const [viewerCount, setViewerCount] = useState(0);
  const [cameraReady, setCameraReady] = useState(false);
  const [status, setStatus] = useState<"idle" | "starting" | "live" | "ending">("idle");
  const [error, setError] = useState("");
  const video = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const peers = useRef(new Map<number, RTCPeerConnection>());
  const pendingIce = useRef(new Map<number, RTCIceCandidateInit[]>());
  const lastSignal = useRef(0);
  const polling = useRef(false);
  const roomIdRef = useRef<number | null>(null);

  useEffect(() => { roomIdRef.current = roomId; }, [roomId]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera preview is not supported in this browser.");
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: { facingMode: "user", width: { ideal: 720 }, height: { ideal: 1280 } },
        });
        if (!alive) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (video.current) {
          video.current.srcObject = stream;
          await video.current.play().catch(() => {});
        }
        setCameraReady(true);
      } catch (error) {
        if (alive) setError((error as Error).message || "Allow camera and microphone access to preview Live.");
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const signal = useCallback(async (id: number, recipientId: number, kind: LiveSignal["kind"], payload: unknown) => {
    await api("/live/" + id + "/signals", { body: { recipientId, kind, payload } });
  }, []);

  const closePeers = useCallback(() => {
    for (const pc of peers.current.values()) pc.close();
    peers.current.clear();
    pendingIce.current.clear();
  }, []);

  const endLive = useCallback(async () => {
    if (roomId) await api("/live/" + roomId, { method: "PATCH" }).catch(() => {});
    closePeers();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (video.current) video.current.srcObject = null;
    setCameraReady(false);
    setRoomId(null);
    setViewerCount(0);
    setStatus("idle");
  }, [roomId, closePeers]);

  const startLive = async () => {
    if (status !== "idle") return;
    setStatus("starting");
    setError("");
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === "undefined") {
        throw new Error("Live streaming is not supported in this browser.");
      }
      const stream = streamRef.current ?? await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: { facingMode: "user", width: { ideal: 720 }, height: { ideal: 1280 } },
      });
      streamRef.current = stream;
      if (video.current) {
        video.current.srcObject = stream;
        await video.current.play().catch(() => {});
      }
      setCameraReady(true);
      const created = await api<{ id: number }>("/live", { body: { title } });
      setRoomId(created.id);
      lastSignal.current = 0;
      setStatus("live");
      toast("You are live. Share your live link with viewers.");
    } catch (e) {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setCameraReady(false);
      setStatus("idle");
      setError((e as Error).message);
    }
  };

  useEffect(() => {
    if (!roomId || status !== "live") return;
    let alive = true;
    const poll = async () => {
      if (!alive || polling.current) return;
      polling.current = true;
      try {
        const result = await api<{ signals: LiveSignal[]; viewerCount?: number; status: string }>("/live/" + roomId + "/signals?after=" + lastSignal.current);
        if (!alive) return;
        if (result.viewerCount !== undefined) setViewerCount(result.viewerCount);
        if (result.status !== "live") {
          toast("Your live session has ended.");
          void endLive();
          return;
        }
        for (const incoming of result.signals) {
          lastSignal.current = Math.max(lastSignal.current, incoming.id);
          const viewerId = incoming.senderId;
          if (incoming.kind === "offer") {
            if (peers.current.has(viewerId)) continue;
            if (peers.current.size >= 4) {
              toast("Live viewer limit reached (4 viewers).");
              continue;
            }
            const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
            peers.current.set(viewerId, pc);
            streamRef.current?.getTracks().forEach((track) => pc.addTrack(track, streamRef.current!));
            pc.onicecandidate = (event) => {
              if (event.candidate) void signal(roomId, viewerId, "ice", event.candidate.toJSON()).catch(() => {});
            };
            pc.onconnectionstatechange = () => {
              if (pc.connectionState === "failed" || pc.connectionState === "closed" || pc.connectionState === "disconnected") {
                pc.close();
                peers.current.delete(viewerId);
                setViewerCount(peers.current.size);
              }
            };
            await pc.setRemoteDescription(new RTCSessionDescription(incoming.payload));
            const queued = pendingIce.current.get(viewerId) ?? [];
            for (const candidate of queued) {
              try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); } catch {}
            }
            pendingIce.current.delete(viewerId);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await signal(roomId, viewerId, "answer", answer);
            continue;
          }
          const pc = peers.current.get(viewerId);
          if (incoming.kind === "ice") {
            const candidate = incoming.payload as RTCIceCandidateInit;
            if (pc?.remoteDescription) {
              try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); } catch {}
            } else {
              pendingIce.current.set(viewerId, [...(pendingIce.current.get(viewerId) ?? []), candidate]);
            }
          }
        }
        setViewerCount((count) => Math.max(count, peers.current.size));
      } catch {
        // Temporary signalling failures do not stop an active live stream.
      } finally {
        polling.current = false;
      }
    };
    void poll();
    const timer = window.setInterval(poll, 1000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [roomId, status, signal, toast, endLive]);

  useEffect(() => () => {
    const activeRoom = roomIdRef.current;
    if (activeRoom) void api("/live/" + activeRoom, { method: "PATCH" }).catch(() => {});
    closePeers();
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, [closePeers]);

  const copyLink = async () => {
    if (!roomId) return;
    const url = location.origin + "/live/" + roomId;
    try {
      await navigator.clipboard.writeText(url);
      toast("Live link copied.");
    } catch {
      toast(url);
    }
  };

  return (
    <div className="live-studio">
      <header className="creator-header">
        <button className="ib" type="button" onClick={() => { if (status === "live") void endLive(); onClose(); }} aria-label="Close"><Icon n="close" /></button>
        <b>Go live</b>
        <span className="live-status">{status === "live" ? "LIVE" : status === "starting" ? "Starting…" : "Preview"}</span>
      </header>
      <div className="live-preview">
        {!cameraReady && status === "idle" && <div className="live-camera-empty"><Avatar u={me} size={68} /><b>Ready when you are</b><small>Allow camera and microphone access to preview your Live.</small></div>}
        <video ref={video} autoPlay playsInline muted className={cameraReady || status === "live" || status === "starting" ? "on" : ""} />
        {status === "live" && <span className="live-pill"><i /> LIVE · {viewerCount} watching</span>}
      </div>
      {status === "idle" ? (
        <div className="live-controls">
          <input className="inp" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} placeholder="Add a title for your live…" />
          {error && <p className="err">{error}</p>}
          <button className="btn live-start" type="button" onClick={() => void startLive()}><Icon n="clips" /> Go live</button>
          <small className="sub">Beta: direct WebRTC connections support up to 4 viewers. Some mobile networks may need a TURN relay.</small>
        </div>
      ) : (
        <div className="live-controls">
          <button className="btn" type="button" onClick={() => void copyLink()}><Icon n="link" /> Copy viewer link</button>
          <button className="btn live-end" type="button" disabled={status === "ending"} onClick={() => void endLive()}><Icon n="close" /> End live</button>
          <small className="sub">Keep this screen open while broadcasting.</small>
        </div>
      )}
    </div>
  );
}
