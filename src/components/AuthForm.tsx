"use client";
import { useState } from "react";
import Link from "next/link";
import { api } from "@/lib/client";
import { Liquid } from "./Liquid";

export default function AuthForm() {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [form, setForm] = useState({ email: "", name: "", password: "" });
  const [error, setError] = useState(() => typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("error") || "" : "");
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(mode === "login" ? "/auth/login" : "/auth/signup", { body: form });
      window.location.assign("/");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <>
      <div className="bg"><i /><i /><i /></div>
      <div className="auth">
        <div className="auth-c glass rise">
          <div className="auth-hero">
            <img className="auth-logo" src="/pixora-login-mark.webp" alt="Pinclips logo" width={128} height={112} />
            <h1 className="auth-wordmark">Pinclips</h1>
          </div>
          <Liquid activeKey={mode} className="seg full" label="Authentication">
            <button type="button" data-k="login" className={mode === "login" ? "on" : ""} onClick={() => { setMode("login"); setError(""); }}>Log in</button>
            <button type="button" data-k="signup" className={mode === "signup" ? "on" : ""} onClick={() => { setMode("signup"); setError(""); }}>Create account</button>
          </Liquid>
          <form key={mode} className="auth-form" onSubmit={submit} style={{ marginTop: 18 }}>
            {mode === "signup" && <label className="f">Full name
              <input className="inp" autoComplete="name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Your name" maxLength={50} required />
            </label>}
            <label className="f">Email address
              <input className="inp" type="email" autoComplete="email" inputMode="email" autoCapitalize="none" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="you@gmail.com" required />
            </label>
            <label className="f">Password
              <input className="inp" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} placeholder="At least 8 characters" minLength={8} required />
            </label>
            {error && <div className="err" role="alert">{error}</div>}
            <button className="btn lime" style={{ width: "100%", padding: 12 }} disabled={busy}>
              {busy ? "Please wait…" : mode === "login" ? "Log in →" : "Create account →"}
            </button>
          </form>
          <div className="auth-seq" key={mode + "-more"}>
          <div className="row" style={{ margin: "16px 0 12px", color: "var(--mu)", fontSize: 12 }}>
            <span style={{ flex: 1, height: 1, background: "var(--ln)" }} />OR<span style={{ flex: 1, height: 1, background: "var(--ln)" }} />
          </div>
          {/* Native form navigation starts the OAuth flow without client-side prefetch. */}
          <form action="/api/auth/google" method="get">
            <button className="btn" type="submit" style={{ width: "100%", padding: 11, display: "flex", alignItems: "center", justifyContent: "center", gap: 10 }} aria-label="Continue with Google">
              <svg width="19" height="19" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.75 7.18l7.73 6C44.43 37.98 46.98 31.9 46.98 24.55z"/><path fill="#FBBC05" d="M10.53 28.59A14.4 14.4 0 0 1 9.75 24c0-1.59.27-3.13.76-4.59l-7.98-6.19A23.9 23.9 0 0 0 0 24c0 3.87.93 7.55 2.56 10.78z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.73-6c-2.14 1.44-4.89 2.3-8.18 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>
              Continue with Google
            </button>
          </form>
          <p className="auth-privacy"><Link href="/privacy" aria-label="Read Pinclips Privacy Policy">Privacy Policy</Link></p>
          </div>
        </div>
      </div>
    </>
  );
}
