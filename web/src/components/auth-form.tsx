"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertCircle, ArrowRight, Loader2 } from "lucide-react";

export function AuthForm({
  mode,
  initialEmail = "",
}: {
  mode: "login" | "signup";
  initialEmail?: string;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    name: "",
    businessName: "",
    email: initialEmail,
    state: "GA",
    password: "",
  });

  const update = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/signup";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
      window.location.href = data.redirect ?? "/app";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3.5">
      {mode === "signup" && (
        <>
          <div>
            <label className="label" htmlFor="name">Your name</label>
            <input
              id="name"
              className="input"
              value={form.name}
              onChange={update("name")}
              placeholder="Jordan Ellis"
              autoComplete="name"
              required
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-[1.4fr_1fr]">
            <div>
              <label className="label" htmlFor="business">Business name</label>
              <input
                id="business"
                className="input"
                value={form.businessName}
                onChange={update("businessName")}
                placeholder="Cedar & Stone Studio"
                required
              />
            </div>
            <div>
              <label className="label" htmlFor="state">Home state</label>
              <select id="state" className="select" value={form.state} onChange={update("state")}>
                <option value="GA">Georgia</option>
                <option value="FL">Florida</option>
              </select>
            </div>
          </div>
        </>
      )}
      <div>
        <label className="label" htmlFor="email">Work email</label>
        <input
          id="email"
          type="email"
          className="input"
          value={form.email}
          onChange={update("email")}
          placeholder="you@studio.com"
          autoComplete="email"
          required
        />
      </div>
      <div>
        <div className="flex items-baseline justify-between">
          <label className="label" htmlFor="password">Password</label>
          {mode === "signup" && <span className="mb-1 text-[10px] text-mist-dim">10+ chars, letter + number</span>}
        </div>
        <input
          id="password"
          type="password"
          className="input"
          value={form.password}
          onChange={update("password")}
          placeholder={mode === "login" ? "Your password" : "Create a password"}
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          minLength={mode === "signup" ? 10 : 1}
          required
        />
      </div>

      {mode === "login" && (
        <div className="text-right">
          <Link href="/forgot" className="link text-[10.5px]">Forgot password?</Link>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-rose/25 bg-rose/[0.06] px-3 py-2 text-[11.5px] text-rose">
          <AlertCircle size={13} className="mt-0.5 shrink-0" />
          {error}
        </div>
      )}

      <button type="submit" disabled={loading} className="btn btn-primary w-full py-2.5">
        {loading ? <Loader2 size={15} className="animate-spin" /> : null}
        {loading
          ? mode === "login" ? "Signing in…" : "Building your workspace…"
          : mode === "login" ? "Sign in" : "Create workspace"}
        {!loading && <ArrowRight size={14} />}
      </button>

      <p className="pt-1 text-center text-[11.5px] text-mist">
        {mode === "login" ? (
          <>
            New to VendorScout?{" "}
            <Link href="/signup" className="link font-medium">Create a workspace</Link>
          </>
        ) : (
          <>
            Already have a workspace?{" "}
            <Link href="/login" className="link font-medium">Sign in</Link>
          </>
        )}
      </p>
    </form>
  );
}
