"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "./ui";

export default function ClipRecorder({ audioUrl, audioLabel, onRecorded }: {
  audioUrl?: string;
  audioLabel?: string;
  onRecorded: (file: File) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const audioContext = useRef<AudioContext | null>(null);
  const trackElement = useRef<HTMLAudioElement | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const timer = useRef<number | null>(null);
  const cancelled = useRef(false);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setStream(null);
    if (video.current) video.current.srcObject = null;
  }, []);

  const startCamera = useCallback(async (mode: "user" | "environment" = facing) => {
    setError("");
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
        throw new Error("Camera recording is not supported in this browser.");
      }
      stopCamera();
      const next = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: mode }, width: { ideal: 1080 }, height: { ideal: 1920 } },
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      streamRef.current = next;
      setStream(next);
      if (video.current) {
        video.current.srcObject = next;
        await video.current.play().catch(() => {});
      }
    } catch (e) {
      setError((e as Error).message || "Camera permission was denied.");
    }
  }, [facing, stopCamera]);

  useEffect(() => {
    cancelled.current = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- camera permission and stream setup synchronize with browser media APIs.
    void startCamera(facing);
    return () => {
      if (timer.current !== null) window.clearInterval(timer.current);
      cancelled.current = true;
      recorderRef.current?.stop();
      trackElement.current?.pause();
      trackElement.current = null;
      void audioContext.current?.close().catch(() => {});
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      if (video.current) video.current.srcObject = null;
    };
  // Camera should be opened once when this recorder mounts.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startRecording = async () => {
    if (!stream || recording) return;
    setError("");
    try {
      const context = new AudioContext();
      audioContext.current = context;
      const destination = context.createMediaStreamDestination();
      const microphone = context.createMediaStreamSource(new MediaStream(stream.getAudioTracks()));
      microphone.connect(destination);
      if (audioUrl) {
        const track = document.createElement("audio");
        track.src = audioUrl;
        track.preload = "auto";
        track.loop = true;
        trackElement.current = track;
        const source = context.createMediaElementSource(track);
        source.connect(destination);
        source.connect(context.destination);
        await context.resume();
        await track.play();
      } else {
        await context.resume();
      }

      const mixed = new MediaStream([
        ...stream.getVideoTracks(),
        ...destination.stream.getAudioTracks(),
      ]);
      const mimeType = ["video/mp4", "video/webm;codecs=vp9,opus", "video/webm"]
        .find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(mixed, mimeType ? { mimeType } : undefined);
      chunks.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.current.push(event.data);
      };
      recorder.onstop = () => {
        const type = recorder.mimeType || "video/webm";
        const blob = new Blob(chunks.current, { type });
        const extension = type.includes("mp4") ? "mp4" : "webm";
        if (blob.size && !cancelled.current) onRecorded(new File([blob], "reel-recording." + extension, { type }));
        trackElement.current?.pause();
        trackElement.current = null;
        void audioContext.current?.close().catch(() => {});
        audioContext.current = null;
        setRecording(false);
        if (timer.current !== null) window.clearInterval(timer.current);
        timer.current = null;
      };
      recorderRef.current = recorder;
      recorder.start(250);
      setSeconds(0);
      setRecording(true);
      timer.current = window.setInterval(() => {
        setSeconds((value) => {
          if (value >= 59) {
            recorderRef.current?.stop();
            return 60;
          }
          return value + 1;
        });
      }, 1000);
    } catch (e) {
      setError((e as Error).message || "Could not start recording.");
      trackElement.current?.pause();
      trackElement.current = null;
      void audioContext.current?.close().catch(() => {});
      audioContext.current = null;
    }
  };

  const stopRecording = () => {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  };

  const switchCamera = async () => {
    if (recording) return;
    const next = facing === "user" ? "environment" : "user";
    setFacing(next);
    await startCamera(next);
  };

  return (
    <div className="clip-recorder">
      <div className="clip-recorder-preview">
        <video ref={video} autoPlay muted playsInline />
        {!stream && <div className="clip-recorder-empty"><Icon n="camera" size={34} /><span>Allow camera and microphone access</span></div>}
        {recording && <span className="clip-recorder-live"><i /> REC · 00:{String(seconds).padStart(2, "0")}</span>}
        {audioLabel && <span className="clip-recorder-audio"><Icon n="music" size={13} /> {audioLabel}</span>}
      </div>
      {error && <p className="err clip-recorder-error">{error}</p>}
      <div className="clip-recorder-controls">
        <button type="button" className="creator-fit-button" onClick={() => void switchCamera()} disabled={!stream || recording} aria-label="Switch camera"><Icon n="refresh-cw" /> Flip</button>
        {recording
          ? <button type="button" className="clip-recorder-stop" onClick={stopRecording} aria-label="Stop recording"><span /></button>
          : <button type="button" className="clip-recorder-start" onClick={() => stream ? void startRecording() : void startCamera()} disabled={false} aria-label="Start recording"><span /></button>}
        <span className="clip-recorder-hint">{recording ? "Tap to finish" : audioUrl ? "Audio + microphone" : "Microphone on"}</span>
      </div>
    </div>
  );
}
