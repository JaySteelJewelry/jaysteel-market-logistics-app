"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertCircle, ArrowRight, CheckCircle2, Loader2 } from "lucide-react";

function ErrorBox({ error }: { error: string }) {
  if (!error) return null;
  return (
    <div className="flex items-start gap-2 rounded-lg border border-rose/25 bg-rose/[0.06] px-3 py-2 text-[11.5px] text-rose">
      <AlertCircle size={13} className="mt-0.5 shrink-0" />
      {error}
    </div>
  );
}

export function ForgotForm() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [devUrl, setDevUrl] = useState("");

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/forgot", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not send the reset link.");
      setMessage(data.message ?? "Check your email for the reset link.");
      setDevUrl(String(data.devResetUrl ?? ""));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the reset link.");
    } finally {
      setLoading(false);
    }
  };

  if (message) {
    return (
      <div className="space-y-4">
        <div className="flex items-start gap-2 rounded-lg border border-signal/25 bg-signal/[0.06] px-3 py-2.5 text-[11.5px] text-signal">
          <CheckCircle2 size={14} className="mt-0.5 shrink-0" />
          {message}
        </div>
        {devUrl && (
          <div className="rounded-lg border border-line bg-[#090e12] p-3 text-[10.5px] leading-relaxed text-mist">
            <p className="font-medium text-paper">Development link</p>
            <p className="mt-0.5">
              Email delivery is not connected, so open the link directly:
            </p>
            <Link href={devUrl.replace(/^https?:\/\/[^/]+/, "")} className="link mt-1 block break-all">
              {devUrl.replace(/^https?:\/\/[^/]+/, "")}
            </Link>
          </div>
        )}
        <Link href="/login" className="btn w-full justify-center">
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-3.5">
      <div>
        <label className="label" htmlFor="email">Work email</label>
        <input
          id="email"
          type="email"
          className="input"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@studio.com"
          autoComplete="email"
          required
        />
      </div>
      <ErrorBox error={error} />
      <button type="submit" disabled={loading} className="btn btn-primary w-full py-2.5">
        {loading ? <Loader2 size={15} className="animate-spin" /> : null}
        {loading ? "Sending…" : "Send reset link"}
        {!loading && <ArrowRight size={14} />}
      </button>
      <p className="pt-1 text-center text-[11.5px] text-mist">
        Remembered it?{" "}
        <Link href="/login" className="link font-medium">Sign in</Link>
      </p>
    </form>
  );
}

export function ResetForm({ token }: { token: string }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/reset", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not reset the password.");
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset the password.");
    } finally {
      setLoading(false);
    }
  };

  if (done) {
    return (
      <div className="space-y-4">
        <div className="flex items-start gap-2 rounded-lg border border-signal/25 bg-signal/[0.06] px-3 py-2.5 text-[11.5px] text-signal">
          <CheckCircle2 size={14} className="mt-0.5 shrink-0" />
          Password updated. Every other device has been signed out.
        </div>
        <Link href="/login" className="btn btn-primary w-full justify-center">
          Sign in with your new password <ArrowRight size={14} />
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-3.5">
      <div>
        <label className="label" htmlFor="password">New password</label>
        <input
          id="password"
          type="password"
          className="input"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="10+ characters, letter and number"
          autoComplete="new-password"
          minLength={10}
          required
        />
      </div>
      <div>
        <label className="label" htmlFor="confirm">Confirm password</label>
        <input
          id="confirm"
          type="password"
          className="input"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          autoComplete="new-password"
          minLength={10}
          required
        />
      </div>
      <ErrorBox error={error} />
      <button type="submit" disabled={loading} className="btn btn-primary w-full py-2.5">
        {loading ? <Loader2 size={15} className="animate-spin" /> : null}
        {loading ? "Updating…" : "Set new password"}
        {!loading && <ArrowRight size={14} />}
      </button>
      <p className="pt-1 text-center text-[11.5px] text-mist">
        Link expired?{" "}
        <Link href="/forgot" className="link font-medium">Request another</Link>
      </p>
    </form>
  );
}
