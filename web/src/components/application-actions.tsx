"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Download, Loader2 } from "lucide-react";

const STATUSES = ["ready", "submitted", "accepted", "declined", "paid", "withdrawn"] as const;

export function ApplicationActions({
  id,
  status,
}: {
  id: string;
  status: string;
}) {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const router = useRouter();

  const update = async (next: string) => {
    setBusy(true);
    try {
      const res = await fetch("/api/applications", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, status: next }),
      });
      if (res.ok) router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      const res = await fetch(`/api/applications/${id}/packet`);
      const text = await res.text();
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="flex items-center gap-1.5">
      <select
        className="select !w-auto !py-1 !text-[10.5px]"
        value={status}
        onChange={(event) => update(event.target.value)}
        disabled={busy}
        aria-label="Application status"
      >
        {STATUSES.map((value) => (
          <option key={value} value={value} className="capitalize">{value}</option>
        ))}
      </select>
      <button type="button" onClick={copy} className="btn btn-sm" title="Copy packet">
        {copied ? <Check size={11} className="text-signal" /> : <Copy size={11} />}
      </button>
      <a href={`/api/applications/${id}/packet`} className="btn btn-sm" title="Download packet">
        {busy ? <Loader2 size={11} className="animate-spin" /> : <Download size={11} />}
      </a>
    </div>
  );
}
