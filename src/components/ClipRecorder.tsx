"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FaceLandmarker as FaceLandmarkerApi } from "@mediapipe/tasks-vision";
import { Icon } from "./ui";

type ARFilter = "none" | "glasses" | "cat" | "puppy";
const FILTERS: { id: ARFilter; label: string }[] = [
  { id: "none", label: "Original" }, { id: "glasses", label: "Shades" },
  { id: "cat", label: "Cat ears" }, { id: "puppy", label: "Puppy" },
];
const WASM_PATH = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm";
const FACE_MODEL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
type Point = { x: number; y: number };

function drawFaceEffect(ctx: CanvasRenderingContext2D, points: Point[], effect: Exclude<ARFilter, "none">, draw: { x: number; y: number; width: number; height: number }) {
  const point = (index: number): Point => ({
    x: draw.x + points[index].x * draw.width,
    y: draw.y + points[index].y * draw.height,
  });
  const leftEye = point(33);
  const rightEye = point(263);
  const nose = point(1);
  const top = point(10);
  const cheekA = point(234);
  const cheekB = point(454);
  const width = Math.max(1, Math.abs(cheekB.x - cheekA.x));
  const centerX = (leftEye.x + rightEye.x) / 2;

  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  if (effect === "glasses") {
    const eyeDistance = Math.hypot(rightEye.x - leftEye.x, rightEye.y - leftEye.y);
    const lensWidth = eyeDistance * 0.46;
    const lensHeight = lensWidth * 0.7;
    const angle = Math.atan2(rightEye.y - leftEye.y, rightEye.x - leftEye.x);
    for (const eye of [leftEye, rightEye]) {
      ctx.save();
      ctx.translate(eye.x, eye.y);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.roundRect(-lensWidth / 2, -lensHeight / 2, lensWidth, lensHeight, lensHeight * 0.28);
      ctx.fillStyle = "rgba(18, 24, 31, 0.9)";
      ctx.fill();
      ctx.lineWidth = Math.max(2, width * 0.018);
      ctx.strokeStyle = "#e9d5a2";
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.moveTo(leftEye.x + lensWidth * 0.48, leftEye.y);
    ctx.lineTo(rightEye.x - lensWidth * 0.48, rightEye.y);
    ctx.strokeStyle = "#e9d5a2";
    ctx.lineWidth = Math.max(2, width * 0.022);
    ctx.stroke();
  }

  if (effect === "cat") {
    const earWidth = width * 0.28;
    const earHeight = width * 0.34;
    for (const side of [-1, 1]) {
      const baseX = centerX + side * width * 0.31;
      const baseY = top.y + width * 0.02;
      ctx.beginPath();
      ctx.moveTo(baseX - earWidth * 0.48, baseY);
      ctx.lineTo(baseX + side * earWidth * 0.1, baseY - earHeight);
      ctx.quadraticCurveTo(baseX + side * earWidth * 0.7, baseY - earHeight * 0.82, baseX + earWidth * 0.5, baseY + earHeight * 0.08);
      ctx.closePath();
      ctx.fillStyle = "#27202c";
      ctx.fill();
      ctx.lineWidth = Math.max(2, width * 0.018);
      ctx.strokeStyle = "#f6c5d8";
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(baseX - earWidth * 0.22, baseY - earHeight * 0.02);
      ctx.lineTo(baseX + side * earWidth * 0.12, baseY - earHeight * 0.69);
      ctx.lineTo(baseX + earWidth * 0.27, baseY + earHeight * 0.01);
      ctx.closePath();
      ctx.fillStyle = "#ec9fbc";
      ctx.fill();
    }
    ctx.beginPath();
    ctx.ellipse(nose.x, nose.y + width * 0.12, width * 0.035, width * 0.025, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#d987a8";
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(nose.x, nose.y + width * 0.13);
    ctx.quadraticCurveTo(nose.x - width * 0.05, nose.y + width * 0.23, nose.x - width * 0.12, nose.y + width * 0.19);
    ctx.moveTo(nose.x, nose.y + width * 0.13);
    ctx.quadraticCurveTo(nose.x + width * 0.05, nose.y + width * 0.23, nose.x + width * 0.12, nose.y + width * 0.19);
    ctx.strokeStyle = "#9e657e";
    ctx.lineWidth = Math.max(2, width * 0.012);
    ctx.stroke();
  }

  if (effect === "puppy") {
    const earWidth = width * 0.27;
    const earHeight = width * 0.4;
    for (const side of [-1, 1]) {
      const cheek = side < 0 ? cheekA : cheekB;
      ctx.beginPath();
      ctx.moveTo(cheek.x, cheek.y - width * 0.1);
      ctx.bezierCurveTo(cheek.x + side * earWidth * 0.18, cheek.y - earHeight,
        cheek.x + side * earWidth * 1.2, cheek.y - earHeight * 0.2,
        cheek.x + side * earWidth * 0.72, cheek.y + earHeight * 0.62);
      ctx.bezierCurveTo(cheek.x + side * earWidth * 0.2, cheek.y + earHeight * 0.58,
        cheek.x + side * earWidth * 0.06, cheek.y + earHeight * 0.2,
        cheek.x, cheek.y - width * 0.1);
      ctx.fillStyle = "#8a5337";
      ctx.fill();
      ctx.lineWidth = Math.max(2, width * 0.018);
      ctx.strokeStyle = "#e5b58f";
      ctx.stroke();
    }
    const noseSize = width * 0.055;
    ctx.beginPath();
    ctx.moveTo(nose.x, nose.y - noseSize * 0.25);
    ctx.lineTo(nose.x - noseSize, nose.y + noseSize * 0.5);
    ctx.quadraticCurveTo(nose.x, nose.y + noseSize * 1.25, nose.x + noseSize, nose.y + noseSize * 0.5);
    ctx.closePath();
    ctx.fillStyle = "#392a28";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(nose.x - width * 0.12, nose.y + width * 0.18, width * 0.045, 0, Math.PI * 2);
    ctx.arc(nose.x + width * 0.12, nose.y + width * 0.18, width * 0.045, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(239, 123, 144, 0.38)";
    ctx.fill();
  }
  ctx.restore();
 
}

export default function ClipRecorder({ audioUrl, audioLabel, onRecorded, mode = "clip" }: {
  audioUrl?: string;
  audioLabel?: string;
  onRecorded: (file: File) => void;
  mode?: "clip" | "story" | "post";
}) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const audioContext = useRef<AudioContext | null>(null);
  const trackElement = useRef<HTMLAudioElement | null>(null);
  const landmarkerRef = useRef<FaceLandmarkerApi | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<ARFilter>("none");
  const [captureMode, setCaptureMode] = useState<"photo" | "video">(() => mode === "clip" ? "video" : "photo");
  const [arStatus, setArStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const timer = useRef<number | null>(null);
  const cancelled = useRef(false);

  useEffect(() => {
    setCaptureMode(mode === "clip" ? "video" : "photo");
  }, [mode]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { FilesetResolver, FaceLandmarker } = await import("@mediapipe/tasks-vision");
        const vision = await FilesetResolver.forVisionTasks(WASM_PATH);
        let instance: FaceLandmarkerApi;
        try {
          instance = await FaceLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: FACE_MODEL, delegate: "GPU" },
            runningMode: "VIDEO",
            numFaces: 1,
          });
        } catch {
          instance = await FaceLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: FACE_MODEL, delegate: "CPU" },
            runningMode: "VIDEO",
            numFaces: 1,
          });
        }
        if (!active) {
          instance.close();
          return;
        }
        landmarkerRef.current = instance;
        setArStatus("ready");
      } catch {
        if (active) setArStatus("unavailable");
      }
    })();
    return () => {
      active = false;
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
    };
  }, []);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    canvasStreamRef.current?.getTracks().forEach((track) => track.stop());
    canvasStreamRef.current = null;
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
        video: { facingMode: { ideal: mode }, width: { ideal: 720 }, height: { ideal: 1280 } },
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (cancelled.current) {
        next.getTracks().forEach((track) => track.stop());
        return;
      }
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
    const videoElement = video.current;
    cancelled.current = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- camera permission and stream setup synchronize with browser media APIs.
    void startCamera(facing);
    return () => {
      cancelled.current = true;
      if (timer.current !== null) window.clearInterval(timer.current);
      recorderRef.current?.stop();
      trackElement.current?.pause();
      trackElement.current = null;
      void audioContext.current?.close().catch(() => {});
      streamRef.current?.getTracks().forEach((track) => track.stop());
      canvasStreamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      canvasStreamRef.current = null;
      if (videoElement) videoElement.srcObject = null;
    };
  // Camera should be opened once when this recorder mounts.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const element = video.current;
    const output = canvas.current;
    const context = output?.getContext("2d", { alpha: false });
    if (!element || !output || !context || !stream) return;
    let frame = 0;
    let lastDetectAt = 0;
    let lastVideoTime = -1;
    let lastFace: Point[] | null = null;
    const outputWidth = 720;
    const outputHeight = 1280;
    output.width = outputWidth;
    output.height = outputHeight;

    const paint = (now: number) => {
      if (element.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && element.videoWidth > 0) {
        const scale = Math.max(outputWidth / element.videoWidth, outputHeight / element.videoHeight);
        const drawWidth = element.videoWidth * scale;
        const drawHeight = element.videoHeight * scale;
        const offsetX = (outputWidth - drawWidth) / 2;
        const offsetY = (outputHeight - drawHeight) / 2;
        context.save();
        if (facing === "user") {
          context.translate(outputWidth, 0);
          context.scale(-1, 1);
        }
        context.clearRect(0, 0, outputWidth, outputHeight);
        context.drawImage(element, offsetX, offsetY, drawWidth, drawHeight);

        if (filter !== "none" && landmarkerRef.current && now - lastDetectAt >= 66 && element.currentTime !== lastVideoTime) {
          try {
            const result = landmarkerRef.current.detectForVideo(element, now);
            lastFace = result.faceLandmarks[0] ?? null;
            lastDetectAt = now;
            lastVideoTime = element.currentTime;
          } catch {
            lastFace = null;
          }
        } else if (filter === "none") {
          lastFace = null;
        }
        if (filter !== "none" && lastFace) {
          drawFaceEffect(context, lastFace, filter, {
            x: offsetX, y: offsetY, width: drawWidth, height: drawHeight,
          });
        }
        context.restore();
      }
      frame = window.requestAnimationFrame(paint);
    };
    frame = window.requestAnimationFrame(paint);
    return () => window.cancelAnimationFrame(frame);
  }, [stream, facing, filter, arStatus]);

  const takePhoto = () => {
    const output = canvas.current;
    if (!output || !stream || recording) return;
    output.toBlob((blob) => {
      if (!blob) {
        setError("Couldn't capture this photo. Please try again.");
        return;
      }
      const name = mode === "story" ? "story-photo.jpg" : "post-photo.jpg";
      onRecorded(new File([blob], name, { type: "image/jpeg" }));
    }, "image/jpeg", 0.94);
  };

  const startRecording = async () => {
    if (!stream || recording) return;
    setError("");
    try {
      const output = canvas.current;
      if (!output || typeof output.captureStream !== "function") {
        throw new Error("AR recording isn't supported in this browser. Use your gallery instead.");
      }
      const videoCapture = output.captureStream(24);
      canvasStreamRef.current = videoCapture;
      const context = new AudioContext();
      audioContext.current = context;
      const destination = context.createMediaStreamDestination();
      const microphoneTracks = stream.getAudioTracks();
      if (microphoneTracks.length) {
        const microphone = context.createMediaStreamSource(new MediaStream(microphoneTracks));
        microphone.connect(destination);
      }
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
        ...videoCapture.getVideoTracks(),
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
        if (blob.size && !cancelled.current) {
          onRecorded(new File([blob], mode === "story" ? "story-recording." + extension : mode === "post" ? "post-recording." + extension : "clip-recording." + extension, { type }));
        }
        trackElement.current?.pause();
        trackElement.current = null;
        void audioContext.current?.close().catch(() => {});
        audioContext.current = null;
        canvasStreamRef.current?.getTracks().forEach((track) => track.stop());
        canvasStreamRef.current = null;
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
      canvasStreamRef.current?.getTracks().forEach((track) => track.stop());
      canvasStreamRef.current = null;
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
      <div className="clip-recorder-preview clip-recorder-ar-preview">
        <video ref={video} autoPlay muted playsInline aria-hidden="true" />
        <canvas ref={canvas} aria-label="Live camera preview with AR face effect" />
        {!stream && <div className="clip-recorder-empty"><Icon n="camera" size={34} /><span>Allow camera and microphone access</span></div>}
        {recording && <span className="clip-recorder-live"><i /> REC · 00:{String(seconds).padStart(2, "0")}</span>}
        {audioLabel && <span className="clip-recorder-audio"><Icon n="music" size={13} /> {audioLabel}</span>}
        <span className="clip-recorder-ar-status">{arStatus === "loading" ? "Loading AR effects…" : arStatus === "ready" ? "Face tracking ready" : "AR offline · camera still works"}</span>
        <span className="clip-recorder-ar-privacy">Face frames processed on this device</span>
      </div>
      {mode !== "clip" && (
        <div className="clip-recorder-capture-modes" role="group" aria-label="Capture mode">
          <button type="button" className={captureMode === "photo" ? "on" : ""} aria-pressed={captureMode === "photo"} onClick={() => setCaptureMode("photo")}>Photo</button>
          <button type="button" className={captureMode === "video" ? "on" : ""} aria-pressed={captureMode === "video"} onClick={() => setCaptureMode("video")}>Video</button>
        </div>
      )}
      <div className="clip-recorder-filters" role="group" aria-label="AR face effects">
        {FILTERS.map((item) => (
          <button key={item.id} type="button" className={filter === item.id ? "on" : ""} aria-pressed={filter === item.id} disabled={item.id !== "none" && arStatus !== "ready"} onClick={() => setFilter(item.id)}>
            {item.label}
          </button>
        ))}
      </div>
      {error && <p className="err clip-recorder-error">{error}</p>}
      <div className="clip-recorder-controls">
        <button type="button" className="creator-fit-button" onClick={() => void switchCamera()} disabled={!stream || recording} aria-label="Switch camera"><Icon n="refresh-cw" /> Flip</button>
        {recording
          ? <button type="button" className="clip-recorder-stop" onClick={stopRecording} aria-label="Stop recording"><span /></button>
          : captureMode === "photo"
            ? <button type="button" className="clip-recorder-start clip-recorder-photo" onClick={takePhoto} disabled={!stream} aria-label="Take photo"><span /></button>
            : <button type="button" className="clip-recorder-start" onClick={() => stream ? void startRecording() : void startCamera()} disabled={false} aria-label="Start recording"><span /></button>}
        <span className="clip-recorder-hint">{recording ? "Tap to finish" : captureMode === "photo" ? "Tap to take a photo" : mode === "story" ? "Record a story · up to 60s" : audioUrl ? "Audio + microphone" : "Record a Clip · up to 60s"}</span>
      </div>
    </div>
  );
}
