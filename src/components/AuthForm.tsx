"use client";
import { useState } from "react";
import { api } from "@/lib/client";
import { Liquid } from "./Liquid";

export default function AuthForm() {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [f, setF] = useState({ username: "", name: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e?: React.FormEvent, creds = f) => {
    e?.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await api(mode === "login" ? "/auth/login" : "/auth/signup", { body: creds });
      window.location.href = "/";
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };

  return (
    <>
      <div className="bg">
        <i />
        <i />
        <i />
      </div>
      <div className="auth">
        <div className="auth-c glass rise">
          <div className="auth-hero">
            <img className="logo-mark auth-logo" src="/pixora-mark.svg" alt="Pixora logo" />
            <h1>Pixora</h1>
            <p className="sub">Your social world — photos, stories, clips and messages.</p>
          </div>
          <Liquid activeKey={mode} className="seg full" label="Login ya signup">
            <button type="button" data-k="login" className={mode === "login" ? "on" : ""} onClick={() => setMode("login")}>
              Login
            </button>
            <button type="button" data-k="signup" className={mode === "signup" ? "on" : ""} onClick={() => setMode("signup")}>
              Naya account
            </button>
          </Liquid>
          <form onSubmit={submit} style={{ marginTop: 18 }}>
            <label className="f">
              Username
              <input className="inp" autoComplete="username" autoCapitalize="none" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} placeholder="e.g. chai.lover" required />
            </label>
            {mode === "signup" && (
              <label className="f rise">
                Naam
                <input className="inp" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Tumhara naam" />
              </label>
            )}
            <label className="f">
              Password
              <input className="inp" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} placeholder="Kam se kam 6 characters" required />
            </label>
            {err && <div className="err">{err}</div>}
            <button className="btn lime" style={{ width: "100%", padding: 12 }} disabled={busy}>
              {busy ? "Ruko zara…" : mode === "login" ? "Andar chalo →" : "Account banao →"}
            </button>
          </form>
          <div className="row" style={{ margin: "16px 0 12px", color: "var(--mu)", fontSize: 12 }}>
            <span style={{ flex: 1, height: 1, background: "var(--ln)" }} />
            ya
            <span style={{ flex: 1, height: 1, background: "var(--ln)" }} />
          </div>
          <button
            className="btn"
            style={{ width: "100%", padding: 11 }}
            disabled={busy}
            onClick={() => {
              setMode("login");
              submit(undefined, { username: "demo", name: "", password: "pulse123" });
            }}
          >
            ✨ Demo account se ghus jao
          </button>
          <p className="sub" style={{ textAlign: "center", marginTop: 12 }}>
            Demo: <b>demo</b> / <b>pulse123</b>
          </p>
        </div>
      </div>
    </>
  );
}
