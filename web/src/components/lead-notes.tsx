"use client";

import { useState } from "react";
import { Check, Loader2 } from "lucide-react";

export function LeadNotes({ id, initial }: { id: string; initial: string }) {
  const [value, setValue] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const save = async () => {
    setSaving(true);
    setSaved(false);
    try {
      const res = await fetch("/api/opportunities", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, action: "note", notes: value }),
      });
      if (res.ok) {
        setSaved(true);
        setTimeout(() => setSaved(false), 2500);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <textarea
        id="lead-notes"
        aria-label="Working notes"
        className="textarea"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Booth preferences, who you spoke to, parking notes, follow-up date…"
        maxLength={2000}
      />
      <div className="mt-2 flex items-center justify-between">
        <span className="text-[10px] text-mist-dim">{value.length}/2000</span>
        <button type="button" onClick={save} disabled={saving} className="btn btn-sm">
          {saving ? <Loader2 size={12} className="animate-spin" /> : saved ? <Check size={12} className="text-signal" /> : null}
          {saved ? "Saved" : "Save notes"}
        </button>
      </div>
    </div>
  );
}
