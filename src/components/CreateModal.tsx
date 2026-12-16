"use client";
import { useEffect, useRef, useState } from "react";
import { api, compressImage, emit, FILTERS, GRADIENTS, uploadFile } from "@/lib/client";
import { useApp } from "./app";
import { Liquid } from "./Liquid";
import { Icon, Modal } from "./ui";

type Tab = "post" | "vibe" | "clip";
type F = { file: File; url: string; type: "image" | "video" };
const EMOJI = ["😂", "😍", "🔥", "✨", "🙌", "☕", "🥹", "😎"];

export default function CreateModal({ tab: t0, onClose }: { tab: Tab; onClose: () => void }) {
  const app = useApp();
  const [tab, setTab] = useState<Tab>(t0);
  const [files, setFiles] = useState<F[]>([]);
  const [caption, setCaption] = useState("");
  const [location, setLocation] = useState("");
  const [filter, setFilter] = useState("none");
  const [commentsOff, setCommentsOff] = useState(false);
  const [hideLikes, setHideLikes] = useState(false);
  const [textMode, setTextMode] = useState(false);
  const [bg, setBg] = useState(0);
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState(0);
  const [err, setErr] = useState("");
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const urls = useRef<string[]>([]);

  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const reset = () => {
    setFiles([]);
    setTextMode(false);
    setCaption("");
    setFilter("none");
    setErr("");
  };
  const changeTab = (t: Tab) => {
    if (busy) return;
    setTab(t);
    reset();
  };

  const add = (list: FileList | File[]) => {
    const arr = [...list].filter((f) => f.type.startsWith("image/") || f.type.startsWith("video/"));
    if (!arr.length) return app.toast("Sirf photo ya video chalegi 📷");
    if (arr.some((f) => f.size > 80 * 1024 * 1024)) return app.toast("File 80MB se choti honi chahiye");
    const mk = (f: File): F => {
      const url = URL.createObjectURL(f);
      urls.current.push(url);
      return { file: f, url, type: f.type.startsWith("video") ? "video" : "image" };
    };
    const made = (tab === "post" ? arr : arr.slice(0, 1)).map(mk);
    if (tab === "clip" && made[0].type !== "video") return app.toast("Clip ke liye video chahiye 🎬");
    setFiles(tab === "post" ? [...files, ...made].slice(0, 10) : made);
  };

  const submit = async () => {
    setBusy(true);
    setErr("");
    setProg(0);
    try {
      if (tab === "vibe") {
        if (textMode) {
          await api("/stories", { body: { type: "text", text: caption, bg: GRADIENTS[bg] } });
        } else {
          const f = files[0];
          const up = await uploadFile(f.type === "image" ? await compressImage(f.file, 1280) : f.file, setProg);
          await api("/stories", { body: { type: up.type, url: up.url, text: caption } });
        }
        emit("gs:stories");
        app.toast("Vibe live hai ✨ 24 ghante tak dikhegi");
      } else {
        const media: { url: string; type: string }[] = [];
        for (let i = 0; i < files.length; i++) {
          const f = files[i];
          const blob = f.type === "image" ? await compressImage(f.file) : f.file;
          const up = await uploadFile(blob, (p) => setProg((i + p) / files.length));
          media.push(up);
        }
        await api("/posts", { body: { kind: tab === "clip" ? "reel" : "post", caption, location, filter, commentsOff, hideLikes, media } });
        emit("gs:posted");
        app.toast(tab === "clip" ? "Clip upload ho gayi 🎬" : "Post live hai 🎉");
      }
      onClose();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  const ready = tab === "vibe" && textMode ? caption.trim().length > 0 : files.length > 0;
  const firstImg = files.find((f) => f.type === "image");
  const css = FILTERS[filter].css;
  const mediaStyle = css !== "none" && tab !== "vibe" ? { filter: css } : undefined;
  const picker = files.length === 0 && !(tab === "vibe" && textMode);

  return (
    <Modal onClose={() => !busy && onClose()} width={picker ? 520 : 880} title="Kuch naya daalo ✨">
      <div className="mb">
        <Liquid activeKey={tab} className="seg full" label="Kya daalna hai">
          {(
            [
              ["post", "Post", "image"],
              ["vibe", "Vibe (24h)", "camera"],
              ["clip", "Clip", "clips"],
            ] as const
          ).map(([k, l, ic]) => (
            <button key={k} data-k={k} className={tab === k ? "on" : ""} onClick={() => changeTab(k)}>
              <Icon n={ic} />
              {l}
            </button>
          ))}
        </Liquid>

        {picker ? (
          <div style={{ marginTop: 16 }}>
            <div
              className={"drop" + (over ? " over" : "")}
              role="button"
              tabIndex={0}
              onClick={() => input.current?.click()}
              onKeyDown={(e) => e.key === "Enter" && input.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                add(e.dataTransfer.files);
              }}
            >
              <Icon n={tab === "clip" ? "clips" : "image"} />
              <b style={{ color: "var(--tx)", fontSize: 15 }}>
                {tab === "clip" ? "Video yahan drop karo" : tab === "vibe" ? "Photo ya video chuno" : "Photos / videos yahan drop karo"}
              </b>
              <span className="sub">ya click karke gallery se chuno {tab === "post" ? "(10 tak)" : ""}</span>
              <span className="btn lime" style={{ marginTop: 4 }}>Gallery kholo</span>
            </div>
            {tab === "vibe" && (
              <button className="btn" style={{ width: "100%", marginTop: 10, padding: 11 }} onClick={() => setTextMode(true)}>
                <Icon n="type" size={15} style={{ verticalAlign: -3, marginRight: 6 }} />
                Sirf text wali vibe banao
              </button>
            )}
            <input
              ref={input}
              type="file"
              hidden
              multiple={tab === "post"}
              accept={tab === "clip" ? "video/*" : "image/*,video/*"}
              onChange={(e) => {
                if (e.target.files) add(e.target.files);
                e.target.value = "";
              }}
            />
          </div>
        ) : (
          <div className="cr" style={{ marginTop: 16 }}>
            <div>
              {tab === "vibe" && textMode ? (
                <div className="pv v" style={{ background: GRADIENTS[bg], display: "grid", placeItems: "center", padding: 20 }}>
                  <textarea
                    className="inp"
                    style={{ background: "none", border: 0, textAlign: "center", fontSize: 24, fontWeight: 700, textShadow: "0 2px 12px rgba(0,0,0,.3)", boxShadow: "none", outline: "none" }}
                    rows={5}
                    maxLength={280}
                    placeholder="Kya chal raha hai dimaag me?"
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    autoFocus
                  />
                </div>
              ) : (
                <div className={"pv" + (tab !== "post" ? " v" : "")}>
                  <div className="car">
                    {files.map((f, i) =>
                      f.type === "video" ? (
                        <video key={f.url + i} src={f.url} muted loop autoPlay playsInline style={mediaStyle} />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={f.url + i} src={f.url} alt="" style={mediaStyle} />
                      ),
                    )}
                  </div>
                </div>
              )}
              {tab === "post" && files.length > 0 && (
                <div className="thumbs" style={{ marginTop: 10 }}>
                  {files.map((f, i) => (
                    <button key={f.url + i} aria-label={`Media ${i + 1}`} onClick={() => document.querySelector<HTMLElement>(".pv .car")?.scrollTo({ left: i * (document.querySelector(".pv .car") as HTMLElement).clientWidth, behavior: "smooth" })}>
                      {f.type === "video" ? <video src={f.url} muted /> : /* eslint-disable-next-line @next/next/no-img-element */ <img src={f.url} alt="" />}
                      <span className="rm" role="button" aria-label="Hatao" onClick={(e) => { e.stopPropagation(); setFiles(files.filter((_, j) => j !== i)); }}>✕</span>
                    </button>
                  ))}
                  {files.length < 10 && (
                    <button onClick={() => input.current?.click()} aria-label="Aur add karo" style={{ background: "rgba(255,255,255,.07)", display: "grid", placeItems: "center", fontSize: 22 }}>+</button>
                  )}
                  <input ref={input} type="file" hidden multiple accept="image/*,video/*" onChange={(e) => { if (e.target.files) add(e.target.files); e.target.value = ""; }} />
                </div>
              )}
              {tab === "vibe" && textMode && (
                <div className="gr" style={{ marginTop: 12, justifyContent: "center" }}>
                  {GRADIENTS.map((g, i) => (
                    <button key={i} aria-label={`Background ${i + 1}`} className={i === bg ? "on" : ""} style={{ ["--g" as string]: g }} onClick={() => setBg(i)} />
                  ))}
                </div>
              )}
            </div>

            <div style={{ display: "grid", gap: 12, alignContent: "start" }}>
              {tab === "post" && firstImg && (
                <div>
                  <p className="sub" style={{ marginBottom: 6 }}>Filter lagao</p>
                  <div className="fl">
                    {Object.entries(FILTERS).map(([k, v]) => (
                      <button key={k} className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={firstImg.url} alt="" style={{ filter: v.css }} />
                        {v.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {!(tab === "vibe" && textMode) && (
                <label className="f" style={{ margin: 0 }}>
                  {tab === "vibe" ? "Vibe pe text (optional)" : "Caption"}
                  <textarea className="inp" rows={tab === "vibe" ? 2 : 4} maxLength={tab === "vibe" ? 280 : 2200} placeholder={tab === "vibe" ? "Kuch likh do…" : "Kuch mast likho… #hashtags aur @mentions bhi chalenge"} value={caption} onChange={(e) => setCaption(e.target.value)} />
                </label>
              )}
              {tab !== "vibe" && (
                <>
                  <div className="row" style={{ flexWrap: "wrap", gap: 4 }}>
                    {EMOJI.map((e) => (
                      <button key={e} className="act" style={{ fontSize: 18, padding: "3px 7px" }} onClick={() => setCaption((c) => c + e)} aria-label={`Emoji ${e}`}>
                        {e}
                      </button>
                    ))}
                    <span className="sub" style={{ marginLeft: "auto" }}>{caption.length}/2200</span>
                  </div>
                  <label className="f" style={{ margin: 0 }}>
                    <span><Icon n="pin" size={13} style={{ verticalAlign: -2 }} /> Jagah</span>
                    <input className="inp" placeholder="Kahan ki hai ye?" value={location} maxLength={80} onChange={(e) => setLocation(e.target.value)} />
                  </label>
                  {[
                    ["Like count chhupao", hideLikes, setHideLikes],
                    ["Comments band karo", commentsOff, setCommentsOff],
                  ].map(([l, v, set]) => (
                    <div className="opt" style={{ padding: "4px 2px" }} key={l as string}>
                      <b style={{ fontWeight: 500 }}>{l as string}</b>
                      <button type="button" className={"tg" + (v ? " on" : "")} role="switch" aria-checked={v as boolean} aria-label={l as string} onClick={() => (set as (b: boolean) => void)(!(v as boolean))} />
                    </div>
                  ))}
                </>
              )}
              {err && <div className="err">{err}</div>}
              {busy && <div className="upl"><i style={{ width: Math.max(6, prog * 100) + "%" }} /></div>}
              <div className="row">
                <button className="btn" disabled={busy} onClick={reset}>Wapas</button>
                <button className="btn lime" style={{ flex: 1, padding: 11 }} disabled={!ready || busy} onClick={submit}>
                  {busy ? `Upload ho raha… ${Math.round(prog * 100)}%` : tab === "vibe" ? "Vibe daalo ✨" : tab === "clip" ? "Clip daalo 🎬" : "Post karo 🚀"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
