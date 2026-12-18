/* eslint-disable @typescript-eslint/no-explicit-any */
export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = opts.method ?? (opts.body !== undefined ? "POST" : "GET");
  const res = await fetch("/api" + path, {
    method,
    headers: opts.body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && typeof location !== "undefined" && !location.pathname.startsWith("/login")) location.href = "/login";
    throw new Error(data.error || "Something went wrong. Please try again.");
  }
  return data as T;
}

export function timeAgo(iso: string | Date) {
  const s = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 45) return "now";
  if (s < 3600) return Math.round(s / 60) + "m";
  if (s < 86400) return Math.round(s / 3600) + "h";
  if (s < 604800) return Math.floor(s / 86400) + "d";
  if (s < 2592000) return Math.floor(s / 604800) + "w";
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export const compact = (n: number) =>
  n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M" : n >= 1e4 ? (n / 1e3).toFixed(1).replace(/\.0$/, "") + "K" : n.toLocaleString("en-IN");

export const FILTERS: Record<string, { label: string; css: string }> = {
  none: { label: "Normal", css: "none" },
  glow: { label: "Glow", css: "saturate(1.3) contrast(1.05) brightness(1.06)" },
  noir: { label: "Noir", css: "grayscale(1) contrast(1.12)" },
  warm: { label: "Chai", css: "sepia(.35) saturate(1.35) brightness(1.03)" },
  cool: { label: "Thanda", css: "hue-rotate(12deg) saturate(1.15) brightness(1.04)" },
  fade: { label: "Fade", css: "contrast(.86) brightness(1.12) saturate(.8)" },
  pop: { label: "Pop", css: "contrast(1.2) saturate(1.55)" },
  dream: { label: "Dream", css: "brightness(1.1) saturate(1.2) contrast(.92) sepia(.12)" },
};

export const GRADIENTS = [
  "linear-gradient(135deg,#c6f432,#0a3d8f)",
  "linear-gradient(135deg,#ff6bbb,#7c3aed)",
  "linear-gradient(135deg,#ffa640,#e0452b)",
  "linear-gradient(135deg,#2fd1c5,#1d3b8f)",
  "linear-gradient(135deg,#a99bff,#2b1b6a)",
  "linear-gradient(135deg,#222a35,#05070a)",
];

export function uploadFile(file: Blob, onProgress?: (p: number) => void): Promise<{ url: string; type: "image" | "video" | "audio" }> {
  return new Promise((resolve, reject) => {
    const fd = new FormData();
    fd.append("file", file, (file as File).name || "upload.jpg");
    const x = new XMLHttpRequest();
    x.open("POST", "/api/upload");
    x.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    x.onload = () => {
      try {
        const d = JSON.parse(x.responseText);
        if (x.status < 300) resolve(d);
        else reject(new Error(d.error || "Upload failed"));
      } catch {
        reject(new Error("Upload failed"));
      }
    };
    x.onerror = () => reject(new Error("Network error. Please try again."));
    x.send(fd);
  });
}

export async function compressImage(file: File, max = 1440, quality = 0.86): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") return file;
  try {
    const bmp = await createImageBitmap(file);
    const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * s);
    c.height = Math.round(bmp.height * s);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", quality));
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

export const emit = (name: string) => window.dispatchEvent(new CustomEvent(name));

let trendingCache: { at: number; value: Promise<{ tags: { tag: string; n: number }[] }> } | null = null;
/** Shared short-lived trending tags request (feed rail, explore and search use it). */
export function getTrending() {
  const now = Date.now();
  if (!trendingCache || now - trendingCache.at > 60_000) {
    trendingCache = { at: now, value: api<{ tags: { tag: string; n: number }[] }>("/trending") };
    trendingCache.value.catch(() => {
      trendingCache = null;
    });
  }
  return trendingCache.value;
}
