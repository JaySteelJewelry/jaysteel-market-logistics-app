"use client";

import { useState } from "react";
import { Loader2, Play } from "lucide-react";

export function DemoButton({
  className = "btn",
  label = "Explore the live demo",
}: {
  className?: string;
  label?: string;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const start = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/demo", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not open the demo.");
      window.location.href = data.redirect ?? "/app";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open the demo.");
      setLoading(false);
    }
  };

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button type="button" onClick={start} disabled={loading} className={className}>
        {loading ? <Loader2 size={15} className="animate-spin" /> : <Play size={14} />}
        {loading ? "Opening workspace…" : label}
      </button>
      {error && <span className="text-[11px] text-rose">{error}</span>}
    </span>
  );
}
