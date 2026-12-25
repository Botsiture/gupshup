"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { Avatar, Icon } from "./ui";
import { useApp } from "./app";

type Person = { avatarUrl: string | null; username: string; name?: string };
type Call = { id: number; callerId: number; calleeId: number; mode: "audio" | "video"; status: "ringing" | "active" | "rejected" | "ended" | "missed" };
type Signal = { id: number; senderId: number; kind: "offer" | "answer" | "ice"; payload: RTCSessionDescriptionInit | RTCIceCandidateInit };

export default function CallPanel({ chatId, meId, other }: { chatId: number; meId: number; other: Person | null }) {
  const { toast } = useApp();
  const [call, setCall] = useState<Call | null>(null);
  const [role, setRole] = useState<"caller" | "callee" | null>(null);
  const [statusText, setStatusText] = useState("");
  const [busy, setBusy] = useState(false);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localRef = useRef<MediaStream | null>(null);
  const remoteRef = useRef<MediaStream | null>(null);
  const localVideo = useRef<HTMLVideoElement>(null);
  const remoteVideo = useRef<HTMLVideoElement>(null);
  const remoteAudio = useRef<HTMLAudioElement>(null);
  const lastSignal = useRef(0);
  const seenSignals = useRef(new Set<number>());
  const pendingIce = useRef<RTCIceCandidateInit[]>([]);
  const pollBusy = useRef(false);
  const callRef = useRef<Call | null>(null);

  useEffect(() => { callRef.current = call; }, [call]);

  const stopMedia = useCallback(() => {
    pcRef.current?.close();
    pcRef.current = null;
    localRef.current?.getTracks().forEach((track) => track.stop());
    localRef.current = null;
    remoteRef.current?.getTracks().forEach((track) => track.stop());
    remoteRef.current = null;
    if (localVideo.current) localVideo.current.srcObject = null;
    if (remoteVideo.current) remoteVideo.current.srcObject = null;
    if (remoteAudio.current) remoteAudio.current.srcObject = null;
  }, []);

  const sendSignal = useCallback(async (id: number, kind: Signal["kind"], payload: unknown) => {
    await api("/calls/" + id + "/signals", { body: { kind, payload } });
  }, []);

  const makePeer = useCallback(async (id: number, mode: "audio" | "video", stream: MediaStream) => {
    if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === "undefined") {
      throw new Error("Calls are not supported by this browser.");
    }
    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:stun1.l.google.com:19302" },
      ],
    });
    pcRef.current = pc;
    stream.getTracks().forEach((track) => pc.addTrack(track, stream));
    pc.ontrack = (event) => {
      const remote = event.streams[0] ?? new MediaStream([event.track]);
      remoteRef.current = remote;
      if (remoteVideo.current) remoteVideo.current.srcObject = remote;
      if (remoteAudio.current) remoteAudio.current.srcObject = remote;
    };
    pc.onicecandidate = (event) => {
      if (event.candidate) void sendSignal(id, "ice", event.candidate.toJSON()).catch(() => {});
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") setStatusText("Connected");
      if (pc.connectionState === "failed") setStatusText("Connection failed — try again");
      if (pc.connectionState === "disconnected") setStatusText("Reconnecting…");
    };
    if (mode === "video" && localVideo.current) localVideo.current.srcObject = stream;
    return pc;
  }, [sendSignal]);

  const acquireMedia = useCallback(async (mode: "audio" | "video") => {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera and microphone access requires HTTPS.");
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: mode === "video" ? { facingMode: "user", width: { ideal: 720 }, height: { ideal: 1280 } } : false,
    });
    localRef.current = stream;
    return stream;
  }, []);

  const flushIce = useCallback(async () => {
    const pc = pcRef.current;
    if (!pc?.remoteDescription) return;
    const queued = pendingIce.current.splice(0);
    for (const candidate of queued) {
      try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); } catch {}
    }
  }, []);

  const start = async (mode: "audio" | "video") => {
    if (busy || call) return;
    setBusy(true);
    setStatusText("Starting call…");
    try {
      const stream = await acquireMedia(mode);
      const result = await api<{ call: Call }>("/chats/" + chatId + "/calls", { body: { mode } });
      setCall(result.call);
      setRole("caller");
      setStatusText("Calling " + (other?.name || other?.username || "user") + "…");
      const pc = await makePeer(result.call.id, mode, stream);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await sendSignal(result.call.id, "offer", offer);
    } catch (error) {
      stopMedia();
      setStatusText("");
      setCall(null);
      const message = error instanceof Error ? error.message : "Could not start the call.";
      toast(message);
    } finally {
      setBusy(false);
    }
  };

  const answer = async () => {
    if (!call || busy) return;
    setBusy(true);
    try {
      const stream = await acquireMedia(call.mode);
      const result = await api<{ signals: Signal[] }>("/calls/" + call.id + "/signals?after=0");
      const offerSignal = result.signals.find((signal) => signal.kind === "offer" && signal.senderId !== meId);
      if (!offerSignal) throw new Error("Call offer was not found. Ask the caller to try again.");
      const pc = await makePeer(call.id, call.mode, stream);
      await pc.setRemoteDescription(new RTCSessionDescription(offerSignal.payload as RTCSessionDescriptionInit));
      for (const signal of result.signals) {
        if (signal.kind === "ice" && signal.senderId !== meId) {
          try { await pc.addIceCandidate(new RTCIceCandidate(signal.payload as RTCIceCandidateInit)); } catch {}
        }
        seenSignals.current.add(signal.id);
        lastSignal.current = Math.max(lastSignal.current, signal.id);
      }
      const answerDescription = await pc.createAnswer();
      await pc.setLocalDescription(answerDescription);
      await api("/calls/" + call.id + "/status", { method: "PATCH", body: { status: "active" } });
      await sendSignal(call.id, "answer", answerDescription);
      setStatusText("Connecting…");
    } catch (error) {
      stopMedia();
      const message = error instanceof Error ? error.message : "Could not answer the call.";
      toast(message);
    } finally {
      setBusy(false);
    }
  };

  const finish = async (nextStatus: "rejected" | "ended") => {
    if (call) await api("/calls/" + call.id + "/status", { method: "PATCH", body: { status: nextStatus } }).catch(() => {});
    stopMedia();
    setCall(null);
    setRole(null);
    setStatusText("");
    setBusy(false);
    setMuted(false);
    setCameraOff(false);
    lastSignal.current = 0;
    seenSignals.current.clear();
    pendingIce.current = [];
  };

  const ended = !!call && (call.status === "ended" || call.status === "rejected" || call.status === "missed");

  useEffect(() => {
    let alive = true;
    const poll = async () => {
      if (!alive || pollBusy.current || ended || document.hidden) return;
      pollBusy.current = true;
      try {
        if (!call) {
          const result = await api<{ call: Call | null }>("/chats/" + chatId + "/calls/active");
          if (alive && result.call) {
            setCall(result.call);
            const nextRole = result.call.callerId === meId ? "caller" : "callee";
            setRole(nextRole);
            setStatusText(nextRole === "callee" ? "Incoming call" : "Calling…");
          }
        } else {
          const result = await api<{ status: Call["status"]; signals: Signal[] }>("/calls/" + call.id + "/signals?after=" + lastSignal.current);
          if (!alive) return;
          if (result.status === "ended" || result.status === "rejected" || result.status === "missed") {
            if (call.status !== result.status) {
              stopMedia();
              setStatusText(result.status === "missed" ? "Missed call" : "Call ended");
              setCall((current) => current ? { ...current, status: result.status } : current);
            }
          } else {
            if (result.status === "active" && call.status !== "active") {
              setCall((current) => current ? { ...current, status: "active" } : current);
              setStatusText("Connecting…");
            }
            for (const signal of result.signals) {
              lastSignal.current = Math.max(lastSignal.current, signal.id);
              if (seenSignals.current.has(signal.id)) continue;
              seenSignals.current.add(signal.id);
              if (signal.senderId === meId) continue;
              const pc = pcRef.current;
              if (signal.kind === "answer" && role === "caller" && pc && !pc.remoteDescription) {
                await pc.setRemoteDescription(new RTCSessionDescription(signal.payload as RTCSessionDescriptionInit));
                await flushIce();
              } else if (signal.kind === "ice") {
                const candidate = signal.payload as RTCIceCandidateInit;
                if (pc?.remoteDescription) {
                  try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); } catch {}
                } else pendingIce.current.push(candidate);
              }
            }
          }
        }
      } catch {
        // A short polling failure should not tear down a live call.
      } finally {
        pollBusy.current = false;
      }
    };
    void poll();
    // Idle threads only need a light check for incoming calls; an active call
    // keeps the faster signalling poll.
    const timer = window.setInterval(poll, call ? 1200 : 3000);
    const onVisible = () => {
      if (!document.hidden) void poll();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [call, ended, chatId, meId, role, flushIce, stopMedia]);

  useEffect(() => {
    if (call?.mode === "video" && localVideo.current && localRef.current) localVideo.current.srcObject = localRef.current;
    if (call?.mode === "video" && remoteVideo.current && remoteRef.current) remoteVideo.current.srcObject = remoteRef.current;
    if (remoteAudio.current && remoteRef.current) remoteAudio.current.srcObject = remoteRef.current;
  }, [call]);

  useEffect(() => () => {
    const current = callRef.current;
    if (current && (current.status === "ringing" || current.status === "active")) {
      void api("/calls/" + current.id + "/status", { method: "PATCH", body: { status: "ended" } }).catch(() => {});
    }
    stopMedia();
  }, [stopMedia]);

  const toggleMic = () => {
    const track = localRef.current?.getAudioTracks()[0];
    if (track) {
      track.enabled = !track.enabled;
      setMuted(!track.enabled);
    }
  };
  const toggleCamera = () => {
    const track = localRef.current?.getVideoTracks()[0];
    if (track) {
      track.enabled = !track.enabled;
      setCameraOff(!track.enabled);
    }
  };

  if (!other) return null;
  return (
    <>
      <div className="call-launchers">
        <button type="button" className="ib call-icon" aria-label="Voice call" title="Voice call" disabled={busy || !!call} onClick={() => void start("audio")}><Icon n="phone" /></button>
        <button type="button" className="ib call-icon" aria-label="Video call" title="Video call" disabled={busy || !!call} onClick={() => void start("video")}><Icon n="video-call" /></button>
      </div>
      {call && (
        <div className="call-overlay" role="dialog" aria-modal="true" aria-label="Pinclips call">
          <div className="call-card">
            {call.mode === "video" ? (
              <div className="call-video-stage">
                <video ref={remoteVideo} autoPlay playsInline />
                <video ref={localVideo} autoPlay playsInline muted className="call-local-video" />
              </div>
            ) : (
              <div className="call-audio-stage">
                <Avatar u={other} size={92} />
                <audio ref={remoteAudio} autoPlay />
              </div>
            )}
            <div className="call-person">
              <b>{other.name || other.username}</b>
              <small>{statusText || (call.status === "ringing" ? "Ringing…" : "Connecting…")}</small>
            </div>
            <div className="call-controls">
              {role === "callee" && call.status === "ringing" && (
                <>
                  <button type="button" className="call-accept" disabled={busy} onClick={() => void answer()}><Icon n="phone" /> Answer</button>
                  <button type="button" className="call-end" onClick={() => void finish("rejected")}><Icon n="close" /> Decline</button>
                </>
              )}
              {!ended && !(role === "callee" && call.status === "ringing") && (
                <>
                  <button type="button" className={"call-control" + (muted ? " on" : "")} onClick={toggleMic} aria-label="Toggle microphone"><Icon n="mute" /></button>
                  {call.mode === "video" && <button type="button" className={"call-control" + (cameraOff ? " on" : "")} onClick={toggleCamera} aria-label="Toggle camera"><Icon n="camera" /></button>}
                  <button type="button" className="call-end" onClick={() => void finish("ended")}><Icon n="close" /> End call</button>
                </>
              )}
              {ended && <button type="button" className="call-end" onClick={() => void finish("ended")}>Close</button>}
            </div>
            <p className="call-footnote">Calls need microphone/camera permission. Connection quality depends on the network.</p>
          </div>
        </div>
      )}
    </>
  );
}
