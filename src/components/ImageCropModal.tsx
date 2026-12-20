"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon, Modal } from "./ui";

export type CropKind = "avatar" | "cover";
type Props = { file: File; kind: CropKind; onClose: () => void; onSave: (file: File) => Promise<void> };
type Size = { width: number; height: number };
type Point = { x: number; y: number };
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export default function ImageCropModal({ file, kind, onClose, onSave }: Props) {
  const stage = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const drag = useRef<{ x: number; y: number; offset: Point } | null>(null);
  const [source, setSource] = useState("");
  const [natural, setNatural] = useState<Size>({ width: 0, height: 0 });
  const [stageSize, setStageSize] = useState<Size>({ width: 0, height: 0 });
  const [offset, setOffset] = useState<Point>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      imageRef.current = image;
      setNatural({ width: image.naturalWidth, height: image.naturalHeight });
      setOffset({ x: 0, y: 0 });
      setZoom(1);
    };
    image.onerror = () => setError("Image could not be opened.");
    image.src = url;
    setSource(url);
    return () => {
      URL.revokeObjectURL(url);
      imageRef.current = null;
    };
  }, [file]);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const read = () => setStageSize({ width: el.clientWidth, height: el.clientHeight });
    read();
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, [kind, source]);

  const ratio = kind === "avatar" ? 1 : 2.8;
  const scale = useMemo(() => {
    if (!natural.width || !natural.height || !stageSize.width || !stageSize.height) return 0;
    return Math.max(stageSize.width / natural.width, stageSize.height / natural.height);
  }, [natural, stageSize]);
  const imageWidth = natural.width * scale * zoom;
  const imageHeight = natural.height * scale * zoom;
  const maxX = Math.max(0, (imageWidth - stageSize.width) / 2);
  const maxY = Math.max(0, (imageHeight - stageSize.height) / 2);
  const currentOffset = { x: clamp(offset.x, -maxX, maxX), y: clamp(offset.y, -maxY, maxY) };

  const move = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const dx = event.clientX - drag.current.x;
    const dy = event.clientY - drag.current.y;
    setOffset({
      x: clamp(drag.current.offset.x + dx, -maxX, maxX),
      y: clamp(drag.current.offset.y + dy, -maxY, maxY),
    });
  };

  const save = async () => {
    const image = imageRef.current;
    if (!image || !scale || busy) return;
    setBusy(true);
    setError("");
    try {
      const outWidth = kind === "avatar" ? 720 : 1600;
      const outHeight = Math.round(outWidth / ratio);
      const effectiveScale = scale * zoom;
      const left = (stageSize.width - imageWidth) / 2 + currentOffset.x;
      const top = (stageSize.height - imageHeight) / 2 + currentOffset.y;
      const sourceWidth = stageSize.width / effectiveScale;
      const sourceHeight = stageSize.height / effectiveScale;
      const sx = clamp(-left / effectiveScale, 0, Math.max(0, image.naturalWidth - sourceWidth));
      const sy = clamp(-top / effectiveScale, 0, Math.max(0, image.naturalHeight - sourceHeight));
      const canvas = document.createElement("canvas");
      canvas.width = outWidth;
      canvas.height = outHeight;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Image editor is unavailable.");
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.drawImage(image, sx, sy, sourceWidth, sourceHeight, 0, 0, outWidth, outHeight);
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((value) => value ? resolve(value) : reject(new Error("Could not crop this image.")), "image/jpeg", 0.92);
      });
      const name = (file.name.replace(/\.[^.]+$/, "") || "pixora-image") + "-crop.jpg";
      await onSave(new File([blob], name, { type: "image/jpeg" }));
      onClose();
    } catch (e) {
      setError((e as Error).message || "Could not save the image.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal onClose={busy ? () => {} : onClose} title={kind === "avatar" ? "Adjust profile photo" : "Adjust cover photo"} width={500} className="image-crop-modal">
      <div className="image-crop-panel">
        <p className="sub image-crop-hint">Drag the image to choose the area. Use the slider to zoom.</p>
        <div
          ref={stage}
          className={"image-crop-stage " + kind}
          style={{
            width: kind === "avatar" ? "min(78vw, 340px)" : "100%",
            height: "auto",
            minHeight: kind === "avatar" ? undefined : 100,
            maxHeight: "48dvh",
            aspectRatio: String(ratio),
            overflow: "hidden",
            position: "relative",
            margin: "0 auto",
            touchAction: "none",
          }}
          onPointerDown={(event) => {
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = { x: event.clientX, y: event.clientY, offset: currentOffset };
          }}
          onPointerMove={move}
          onPointerUp={() => { drag.current = null; }}
          onPointerCancel={() => { drag.current = null; }}
        >
          {source && natural.width > 0 && scale > 0 && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={source}
              alt="Crop preview"
              draggable={false}
              style={{
                position: "absolute",
                display: "block",
                left: "calc(50% + " + currentOffset.x + "px)",
                top: "calc(50% + " + currentOffset.y + "px)",
                width: imageWidth,
                height: imageHeight,
                maxWidth: "none",
                maxHeight: "none",
                objectFit: "fill",
                transform: "translate(-50%, -50%)",
                transformOrigin: "center center",
                pointerEvents: "none",
                userSelect: "none",
              }}
            />
          )}
          <span className="image-crop-frame" />
        </div>
        <label className="image-crop-zoom">
          <span><Icon n="minus" size={14} /> Zoom <b>{zoom.toFixed(1)}×</b></span>
          <input type="range" min="1" max="3" step="0.01" value={zoom} onChange={(event) => setZoom(Number(event.target.value))} />
          <Icon n="plus" size={14} />
        </label>
        <div className="image-crop-actions">
          <button type="button" className="btn" disabled={busy} onClick={() => { setZoom(1); setOffset({ x: 0, y: 0 }); }}>Reset</button>
          <button type="button" className="btn lime" disabled={busy || !natural.width || !stageSize.width} onClick={() => void save()}>
            {busy ? "Saving…" : "Use this crop"}
          </button>
        </div>
        {error && <p className="image-crop-error">{error}</p>}
      </div>
    </Modal>
  );
}
