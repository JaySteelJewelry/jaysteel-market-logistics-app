"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Loader2, Radar, X } from "lucide-react";
import { Modal } from "@/components/modal";

interface ScanResponse {
  ok?: boolean;
  error?: string;
  status?: string;
  stats?: {
    countiesScanned: number;
    sourcesChecked?: number;
    pagesFetched: number;
    discovered: number;
    verified: number;
    skipped: number;
    errors: number;
    durationMs: number;
  };
  log?: { t: string; level: string; agent: string; message: string }[];
}

export function RunSweepButton({
  agentId,
  label = "Run sweep",
  className = "btn btn-primary",
}: {
  agentId?: string;
  label?: string;
  className?: string;
}) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ScanResponse | null>(null);
  const logBox = useRef<HTMLDivElement>(null);
  const router = useRouter();

  // The log reads oldest-first; open the report on its last line so the outcome
  // is visible instead of the first few entries.
  useEffect(() => {
    const box = logBox.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [result]);

  const run = async () => {
    setLoading(true);
    setResult(null);
    try {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(agentId ? { agentId } : {}),
      });
      const data = (await res.json()) as ScanResponse;
      if (!res.ok) {
        setResult({ error: data.error ?? "Sweep failed." });
        return;
      }
      setResult(data);
      router.refresh();
    } catch {
      setResult({ error: "The sweep could not reach the server." });
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <button type="button" onClick={run} disabled={loading} aria-busy={loading} className={className}>
        {loading ? <Loader2 size={14} className="animate-spin" /> : <Radar size={14} />}
        {loading ? "Sweeping counties…" : label}
      </button>

      <Modal
        open={Boolean(result) || loading}
        onClose={() => setResult(null)}
        labelledBy="sweep-title"
        dismissible={!loading}
        className="card flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rise"
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <div className="flex items-center gap-2">
            {loading ? (
              <Loader2 size={15} className="animate-spin text-signal" aria-hidden="true" />
            ) : result?.error ? (
              <AlertTriangle size={15} className="text-amber" aria-hidden="true" />
            ) : (
              <CheckCircle2 size={15} className="text-signal" aria-hidden="true" />
            )}
            <span id="sweep-title" className="text-[13px] font-semibold">
              {loading ? "Fleet sweeping" : result?.error ? "Sweep did not run" : "Sweep complete"}
            </span>
          </div>
          {!loading && (
            <button
              type="button"
              onClick={() => setResult(null)}
              className="rounded-md p-1 text-mist hover:bg-white/5"
              aria-label="Close sweep report"
            >
              <X size={15} aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {loading && (
            <div className="space-y-2 font-mono text-[11px] text-mist" role="status" aria-live="polite">
              <p><span className="text-signal">›</span> queueing least-recently-scanned counties…</p>
              <p><span className="text-signal">›</span> dispatching scout cells to live sources…</p>
              <p><span className="text-signal">›</span> screening desk will verify new leads…</p>
              <p className="text-mist-dim">This usually takes 5–25 seconds.</p>
            </div>
          )}
              {result?.error && (
                <div className="space-y-3">
                  <p className="text-[12.5px] leading-relaxed text-mist">{result.error}</p>
                  {/vendor profile/i.test(result.error) && (
                    <a href="/app/settings?tab=vendor" className="btn btn-sm">Complete vendor profile</a>
                  )}
                </div>
              )}
              {result?.stats && (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      ["sources", result.stats.sourcesChecked ?? result.stats.countiesScanned],
                      ["new leads", result.stats.discovered],
                      ["verified", result.stats.verified],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-lg bg-[#0a0f14] p-2.5">
                        <p className="text-[10px] uppercase tracking-[0.12em] text-mist">{label}</p>
                        <p className="mt-1 font-mono text-[20px] leading-none text-signal">{value}</p>
                      </div>
                    ))}
                  </div>
                  <p className="mt-2 text-[10.5px] text-mist">
                    {result.stats.pagesFetched} pages fetched · {result.stats.skipped} screened out ·{" "}
                    {(result.stats.durationMs / 1000).toFixed(1)}s
                    {result.stats.errors > 0 && (
                      <> · <span className="text-amber">{result.stats.errors} errors</span></>
                    )}
                  </p>
                  <div
                    ref={logBox}
                    className="mt-3 max-h-52 space-y-1.5 overflow-y-auto rounded-lg border border-line bg-[#070b0e] p-3 font-mono text-[10px] leading-relaxed"
                  >
                    {(result.log ?? []).slice(-14).map((entry, i) => (
                      <p
                        key={i}
                        className={
                          entry.level === "success"
                            ? "text-signal/90"
                            : entry.level === "warn"
                              ? "text-amber/90"
                              : entry.level === "error"
                                ? "text-rose/90"
                                : "text-mist"
                        }
                      >
                        <span className="text-mist-dim">{entry.t.slice(11, 19)}</span>{" "}
                        <span className="text-cyan/70">[{entry.agent}]</span> {entry.message}
                      </p>
                    ))}
                  </div>
                  <div className="mt-3 flex justify-end">
                    <button type="button" onClick={() => setResult(null)} className="btn btn-sm">
                      Close
                    </button>
                  </div>
                </>
              )}
        </div>
      </Modal>
    </>
  );
}
