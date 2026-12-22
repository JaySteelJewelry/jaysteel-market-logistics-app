"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RotateCcw } from "lucide-react";

function useRetrial() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();

  const post = async (body: Record<string, unknown>, fallback: string) => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/sources/retrial", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? fallback);
        return;
      }
      router.refresh();
    } catch {
      setError("The server could not be reached.");
    } finally {
      setBusy(false);
    }
  };

  return { busy, error, post };
}

export function SourceRetrial({ sourceId, name }: { sourceId: string; name: string }) {
  const { busy, error, post } = useRetrial();

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={() => post({ sourceId }, `Could not re-trial ${name}.`)}
        disabled={busy}
        className="btn btn-sm gap-1"
        title={`Reset ${name} and give it a fresh probation window`}
      >
        {busy ? <Loader2 size={11} className="animate-spin" /> : <RotateCcw size={11} />}
        {busy ? "Re-trialing…" : "Re-trial"}
      </button>
      {error && <span className="max-w-[180px] text-right text-[9.5px] text-rose">{error}</span>}
    </div>
  );
}

/** Clear every park in this workspace, not just one source. */
export function SourceParksReset({ count }: { count: number }) {
  const { busy, error, post } = useRetrial();

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={() => post({ all: true }, "Could not reset the parked sources.")}
        disabled={busy}
        className="btn btn-sm gap-1"
        title="Return every parked source to rotation with a fresh probation window"
      >
        {busy ? <Loader2 size={11} className="animate-spin" /> : <RotateCcw size={11} />}
        {busy ? "Resetting…" : `Re-trial all ${count}`}
      </button>
      {error && <span className="max-w-[200px] text-right text-[9.5px] text-rose">{error}</span>}
    </div>
  );
}
