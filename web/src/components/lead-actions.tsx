"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Bookmark, EyeOff, Loader2 } from "lucide-react";

export function LeadActions({
  id,
  saved,
  status,
  showReview = false,
}: {
  id: string;
  saved: boolean;
  status: string;
  showReview?: boolean;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [isSaved, setIsSaved] = useState(Boolean(saved));
  const [isSkipped, setIsSkipped] = useState(status === "skipped");
  const router = useRouter();

  const act = async (action: "save" | "unsave" | "skip" | "unskip" | "review") => {
    setBusy(action);
    try {
      const res = await fetch("/api/opportunities", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, action }),
      });
      if (res.ok) {
        if (action === "save") setIsSaved(true);
        if (action === "unsave") setIsSaved(false);
        if (action === "skip") setIsSkipped(true);
        if (action === "unskip") setIsSkipped(false);
        router.refresh();
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex items-center gap-1">
      {showReview && (
        <button
          type="button"
          onClick={() => act("review")}
          disabled={busy !== null}
          className="btn btn-ghost btn-sm gap-1 text-[10.5px]"
        >
          {busy === "review" ? <Loader2 size={12} className="animate-spin" /> : null}
          Review
        </button>
      )}
      <button
        type="button"
        onClick={() => act(isSaved ? "unsave" : "save")}
        disabled={busy !== null}
        title={isSaved ? "Remove from saved" : "Save opportunity"}
        aria-label={isSaved ? "Remove from saved" : "Save opportunity"}
        aria-pressed={isSaved}
        className={`btn btn-ghost btn-sm ${isSaved ? "text-signal" : "text-mist"}`}
      >
        {busy === "save" || busy === "unsave" ? (
          <Loader2 size={13} className="animate-spin" />
        ) : (
          <Bookmark size={13} fill={isSaved ? "currentColor" : "none"} />
        )}
      </button>
      <button
        type="button"
        onClick={() => act(isSkipped ? "unskip" : "skip")}
        disabled={busy !== null}
        title={isSkipped ? "Restore lead" : "Skip this lead"}
        aria-label={isSkipped ? "Restore lead" : "Skip this lead"}
        aria-pressed={isSkipped}
        className={`btn btn-ghost btn-sm ${isSkipped ? "text-rose" : "text-mist"}`}
      >
        {busy === "skip" || busy === "unskip" ? (
          <Loader2 size={13} className="animate-spin" />
        ) : (
          <EyeOff size={13} />
        )}
      </button>
    </div>
  );
}
