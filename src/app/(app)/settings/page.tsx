"use client";
import { useEffect, useRef, useState } from "react";
import { api, compressImage, uploadFile } from "@/lib/client";
import type { MeDTO } from "@/lib/types";
import { useApp } from "@/components/app";
import { Avatar, Icon, Modal, VB } from "@/components/ui";
import { Switch as GlassSwitch } from "@/components/liquid-glass/controls/Switch";
import ImageCropModal, { type CropKind } from "@/components/ImageCropModal";

const ACCENTS: [string, string, string][] = [
  ["lime", "#c6f432", "Nimbu"],
  ["pink", "#ff62d2", "Gulabi"],
  ["cyan", "#4fd8ff", "Aasmani"],
  ["orange", "#ffa640", "Kesariya"],
  ["violet", "#a99bff", "Jamuni"],
];

function Switch({ on, set }: { on: boolean; set: (v: boolean) => void; label: string }) {
  const [color, setColor] = useState("#ff62d2");
  useEffect(() => {
    const read = () => setColor(getComputedStyle(document.documentElement).getPropertyValue("--lime").trim() || "#ff62d2");
    read();
    window.addEventListener("gs:accent", read);
    return () => window.removeEventListener("gs:accent", read);
  }, []);
  return <GlassSwitch label="" checked={on} onChange={set} color={color} />;
}

export default function SettingsPage() {
  const { me, patchMe, toast } = useApp();
  const [f, setF] = useState({ name: me.name, username: me.username, bio: me.bio, website: me.website });
  const [saving, setSaving] = useState(false);
  const [accent, setAccent] = useState("pink");
  const [calm, setCalm] = useState(false);
  const [pw, setPw] = useState({ current: "", next: "" });
  const [blocked, setBlocked] = useState<{ id: number; username: string; name: string; avatarUrl: string | null; verified: boolean }[]>([]);
  const [del, setDel] = useState(false);
  const [delPw, setDelPw] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const bannerFile = useRef<HTMLInputElement>(null);
  const [bannerBusy, setBannerBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [cropSelection, setCropSelection] = useState<{ file: File; kind: CropKind } | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAccent(document.documentElement.dataset.accent || "pink");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCalm(document.documentElement.classList.contains("calm"));
    api<{ items: typeof blocked }>("/blocked").then((d) => setBlocked(d.items)).catch(() => {});
  }, []);

  const apply = (d: { me: MeDTO }) => patchMe(d.me);
  const save = async () => {
    setSaving(true);
    try {
      apply(await api("/me", { method: "PATCH", body: f }));
      toast("Profile saved");
    } catch (e) {
      toast((e as Error).message);
    }
    setSaving(false);
  };
  const toggle = async (k: "isPrivate" | "hideLikes", v: boolean) => {
    patchMe({ [k]: v });
    try {
      apply(await api("/me", { method: "PATCH", body: { [k]: v } }));
      toast(k === "isPrivate" ? (v ? "Your account is now private" : "Your account is now public") : v ? "Like counts are now hidden" : "Like counts are now visible");
    } catch (e) {
      patchMe({ [k]: !v });
      toast((e as Error).message);
    }
  };
  const photo = async (file: File) => {
    if (photoBusy) return;
    setPhotoBusy(true);
    try {
      const up = await uploadFile(await compressImage(file, 600));
      const result = await api<{ me: MeDTO }>("/me", { method: "PATCH", body: { avatarUrl: up.url } });
      apply(result);
      window.dispatchEvent(new Event("gs:profile"));
      toast("Profile photo updated");
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setPhotoBusy(false);
    }
  };
  const banner = async (image: File) => {
    setBannerBusy(true);
    try {
      const up = await uploadFile(await compressImage(image, 1800, 0.84));
      apply(await api("/me", { method: "PATCH", body: { bannerUrl: up.url } }));
      toast("Cover photo updated");
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBannerBusy(false);
    }
  };
  const removeBanner = async () => {
    setBannerBusy(true);
    try {
      apply(await api("/me", { method: "PATCH", body: { bannerUrl: null } }));
      toast("Cover photo removed");
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBannerBusy(false);
    }
  };

  const setAcc = (k: string) => {
    setAccent(k);
    document.documentElement.setAttribute("data-accent", k);
    localStorage.setItem("gs-accent", k);
    window.dispatchEvent(new Event("gs:accent"));
  };
  const setCalmMode = (v: boolean) => {
    setCalm(v);
    document.documentElement.classList.toggle("calm", v);
    localStorage.setItem("gs-calm", v ? "1" : "0");
  };

  return (
    <div style={{ maxWidth: 760, margin: "0 auto" }}>
      <div className="head rise">
        <div>
          <h1>Settings</h1>
          <p className="sub">Manage your profile, privacy and appearance here</p>
        </div>
      </div>

      <div className="lite card rise" style={{ ["--i" as string]: 1, marginBottom: 12 }}>
        <h2 style={{ marginBottom: 10 }}>Cover photo</h2>
        <div className="settings-cover-preview" style={me.bannerUrl ? { backgroundImage: `linear-gradient(180deg,transparent,rgba(0,0,0,.35)),url("${me.bannerUrl}")` } : undefined}>
          {!me.bannerUrl && <span className="sub">Add a cover photo to personalise your profile</span>}
        </div>
        <div className="row" style={{ marginTop: 10, flexWrap: "wrap" }}>
          <button className="btn lime" disabled={bannerBusy} onClick={() => bannerFile.current?.click()}>
            <Icon n="image" size={14} style={{ verticalAlign: -2, marginRight: 6 }} />
            {bannerBusy ? "Uploading…" : me.bannerUrl ? "Change cover" : "Add cover"}
          </button>
          {me.bannerUrl && <button className="btn" disabled={bannerBusy} onClick={() => void removeBanner()}>Remove</button>}
        </div>
        <input ref={bannerFile} type="file" hidden accept="image/jpeg,image/png,image/webp,image/avif" onChange={(e) => { const x = e.target.files?.[0]; if (x) setCropSelection({ file: x, kind: "cover" }); e.target.value = ""; }} />
      </div>

      <div className="lite card rise" style={{ ["--i" as string]: 2, marginBottom: 12 }}>
        <h2 style={{ marginBottom: 12 }}>Profile</h2>
        <div className="row" style={{ gap: 14, marginBottom: 16 }}>
          <Avatar u={me} size={72} />
          <div>
            <b>{me.name}<VB show={me.verified} /></b>
            <div className="row" style={{ marginTop: 8 }}>
              <button className="btn sm lime" disabled={photoBusy} onClick={() => file.current?.click()}><Icon n="camera" size={13} style={{ verticalAlign: -2, marginRight: 5 }} />{photoBusy ? "Uploading…" : "Change photo"}</button>
              {me.avatarUrl && <button className="btn sm" onClick={async () => { apply(await api("/me", { method: "PATCH", body: { avatarUrl: null } })); toast("Profile photo removed"); }}>Remove</button>}
            </div>
            <input ref={file} type="file" hidden accept="image/*" onChange={(e) => { const x = e.target.files?.[0]; if (x) setCropSelection({ file: x, kind: "avatar" }); e.target.value = ""; }} />
          </div>
        </div>
        <div className="g" style={{ ["--c" as string]: "1fr 1fr", marginBottom: 0 }}>
          <label className="f">Name<input className="inp" value={f.name} maxLength={50} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label className="f">Username<input className="inp" value={f.username} maxLength={24} autoCapitalize="none" onChange={(e) => setF({ ...f, username: e.target.value })} /></label>
        </div>
        <label className="f">Bio<textarea className="inp" rows={3} maxLength={200} value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} placeholder="Tell people about yourself…" /></label>
        <label className="f">Website / link<input className="inp" value={f.website} maxLength={100} onChange={(e) => setF({ ...f, website: e.target.value })} placeholder="yoursite.com" /></label>
        <button className="btn lime" disabled={saving} onClick={save}>{saving ? "Saving…" : "Save"}</button>
      </div>

      <div className="lite card rise" style={{ ["--i" as string]: 2, marginBottom: 12 }}>
        <h2>Privacy</h2>
        <div className="opt"><div><b>Private account</b><p className="sub">Only approved followers can see your posts</p></div><Switch on={me.isPrivate} set={(v) => toggle("isPrivate", v)} label="Private account" /></div>
        <div className="opt" style={{ borderTop: "1px solid var(--ln)" }}><div><b>Hide like counts</b><p className="sub">Like counts will be hidden on all your posts.</p></div><Switch on={me.hideLikes} set={(v) => toggle("hideLikes", v)} label="Hide like counts" /></div>
      </div>

      <div className="lite card rise" style={{ ["--i" as string]: 3, marginBottom: 12 }}>
        <h2>Look & feel</h2>
        <p className="sub" style={{ margin: "4px 0 12px" }}>Choose an accent colour for the entire app</p>
        <div className="row" style={{ gap: 12, flexWrap: "wrap" }}>
          {ACCENTS.map(([k, c, n]) => (
            <button key={k} className={"swatch" + (accent === k ? " on" : "")} style={{ ["--c" as string]: c }} aria-label={n} title={n} onClick={() => setAcc(k)} />
          ))}
        </div>
        <div className="opt" style={{ borderTop: "1px solid var(--ln)", marginTop: 12 }}><div><b>Calm mode</b><p className="sub">Reduce animations to save battery and minimize motion.</p></div><Switch on={calm} set={setCalmMode} label="Calm mode" /></div>
      </div>

      <div className="lite card rise" style={{ ["--i" as string]: 4, marginBottom: 12 }}>
        <h2 style={{ marginBottom: 8 }}>Change password</h2>
        <div className="g" style={{ ["--c" as string]: "1fr 1fr", marginBottom: 0 }}>
          <label className="f">Current password<input className="inp" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></label>
          <label className="f">New password<input className="inp" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></label>
        </div>
        <button className="btn" disabled={!pw.current || pw.next.length < 6} onClick={async () => { try { await api("/me/password", { body: pw }); setPw({ current: "", next: "" }); toast("Password updated"); } catch (e) { toast((e as Error).message); } }}>Update</button>
      </div>

      <div className="lite card rise" style={{ ["--i" as string]: 5, marginBottom: 12 }}>
        <h2 style={{ marginBottom: 8 }}>Blocked accounts</h2>
        {blocked.length === 0 ? <p className="sub">You haven&apos;t blocked anyone</p> : blocked.map((b) => (
          <div key={b.id} className="li" style={{ cursor: "default" }}>
            <Avatar u={b} size={38} />
            <p><b>{b.username}</b><small>{b.name}</small></p>
            <button className="btn sm" onClick={async () => { await api(`/users/${b.username}/block`, { body: { on: false } }); setBlocked((l) => l.filter((x) => x.id !== b.id)); toast("User unblocked"); }}>Unblock</button>
          </div>
        ))}
      </div>

      <div className="lite card rise" style={{ ["--i" as string]: 6, marginBottom: 12 }}>
        <h2 style={{ marginBottom: 8 }}>Account</h2>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <button className="btn" onClick={async () => { await api("/auth/logout", { body: {} }); window.location.href = "/login"; }}><Icon n="logout" size={14} style={{ verticalAlign: -2, marginRight: 6 }} />Logout</button>
          <button className="btn red" onClick={() => setDel(true)}>Delete account</button>
        </div>
      </div>

      {cropSelection && (
        <ImageCropModal
          file={cropSelection.file}
          kind={cropSelection.kind}
          onClose={() => setCropSelection(null)}
          onSave={cropSelection.kind === "avatar" ? photo : banner}
        />
      )}
      {del && (
        <Modal onClose={() => setDel(false)} title="Delete account?" width={420}>
          <div className="mb">
            <p className="sub" style={{ marginBottom: 12 }}>All your posts, stories and messages will be permanently deleted. Enter your password to confirm.</p>
            <input className="inp" type="password" placeholder="Password" value={delPw} onChange={(e) => setDelPw(e.target.value)} autoFocus />
            <button className="btn red" style={{ width: "100%", marginTop: 12, padding: 11 }} disabled={!delPw} onClick={async () => { try { await api("/me", { method: "DELETE", body: { password: delPw } }); window.location.href = "/login"; } catch (e) { toast((e as Error).message); } }}>Yes, delete my account</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
