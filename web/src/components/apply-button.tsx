"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  CheckCircle2,
  Download,
  Loader2,
  Mail,
  Send,
  X,
} from "lucide-react";
import { Modal } from "@/components/modal";

interface ApplyResult {
  ok?: boolean;
  error?: string;
  code?: string;
  sent?: boolean;
  message?: string;
  application?: { id: string; status: string; channel: string; recipient: string };
  packet?: {
    subject: string;
    body: string;
    recipient: string;
    channel: "email" | "portal" | "mail";
    mailto: string | null;
    profileComplete: number;
  };
}

export function ApplyButton({
  eventId,
  title,
  registrationUrl,
  className = "btn btn-primary btn-sm",
  label = "Apply in one tap",
}: {
  eventId: string;
  title: string;
  registrationUrl?: string;
  className?: string;
  label?: string;
}) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ApplyResult | null>(null);
  const [copied, setCopied] = useState(false);
  const router = useRouter();

  const submit = async () => {
    setLoading(true);
    setResult(null);
    setCopied(false);
    try {
      const res = await fetch("/api/applications", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ eventId, mode: "send" }),
      });
      const data = (await res.json()) as ApplyResult;
      if (!res.ok) {
        setResult({ error: data.error ?? "Could not prepare the application.", code: data.code });
        return;
      }
      setResult(data);
      router.refresh();
    } catch {
      setResult({ error: "The application service did not respond." });
    } finally {
      setLoading(false);
    }
  };

  const copyPacket = async () => {
    if (!result?.packet) return;
    try {
      await navigator.clipboard.writeText(
        `Subject: ${result.packet.subject}\n\n${result.packet.body}`,
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  const close = () => setResult(null);

  return (
    <>
      <button type="button" onClick={submit} disabled={loading} className={className} title={title}>
        {loading ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />}
        {loading ? "Preparing…" : label}
      </button>

            <Modal
        open={Boolean(result)}
        onClose={close}
        labelledBy="apply-title"
        className="card max-h-[92vh] w-full max-w-xl overflow-hidden rise"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
          <div className="flex items-start gap-2">
            {result?.error ? (
              <span className="mt-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-amber/10 text-amber">
                !
              </span>
            ) : (
              <CheckCircle2 size={18} className="mt-0.5 text-signal" aria-hidden="true" />
            )}
            <div>
              <p id="apply-title" className="text-[13px] font-semibold">
                {result?.error
                  ? "Application needs attention"
                  : result?.sent
                    ? "Application sent"
                    : "Packet ready"}
              </p>
              <p className="mt-0.5 text-[11px] text-mist">{title}</p>
            </div>
          </div>
          <button type="button" onClick={close} className="rounded-md p-1 text-mist hover:bg-white/5" aria-label="Close application packet">
            <X size={15} aria-hidden="true" />
          </button>
        </div>

            <div className="max-h-[70vh] overflow-y-auto p-4">
              {result?.error && (
                <div className="space-y-3">
                  <p className="text-[12.5px] leading-relaxed text-mist">{result.error}</p>
                  {result.code === "profile_required" && (
                    <a href="/app/settings?tab=vendor" className="btn btn-sm btn-primary">
                      Open vendor profile
                    </a>
                  )}
                </div>
              )}

              {result?.message && (
                <p className="rounded-lg bg-[#090e12] px-3 py-2 text-[11.5px] leading-relaxed text-mist">
                  {result.message}
                </p>
              )}

              {result?.packet && (
                <>
                  <div className="mt-3 rounded-lg bg-[#070b0e] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold text-paper">{result.packet.subject}</p>
                      <span className="chip">{result.packet.channel}</span>
                    </div>
                    <pre className="mt-2 max-h-56 overflow-y-auto whitespace-pre-wrap font-mono text-[10.5px] leading-relaxed text-mist">
                      {result.packet.body}
                    </pre>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    {result.packet.mailto && (
                      <a href={result.packet.mailto} className="btn btn-primary btn-sm">
                        <Mail size={12} /> Open in email app
                      </a>
                    )}
                    {registrationUrl && (
                      <a
                        href={registrationUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-sm"
                      >
                        <ArrowUpRight size={12} /> Organizer portal
                      </a>
                    )}
                    <button type="button" onClick={copyPacket} className="btn btn-sm">
                      {copied ? <CheckCircle2 size={12} className="text-signal" /> : null}
                      {copied ? "Copied" : "Copy packet"}
                    </button>
                    {result.application && (
                      <a
                        href={`/api/applications/${result.application.id}/packet`}
                        className="btn btn-sm"
                      >
                        <Download size={12} /> Download
                      </a>
                    )}
                  </div>
                  <p className="mt-3 text-[10px] leading-relaxed text-mist-dim">
                    {result.sent
                      ? "VendorScout emailed the packet and logged it on the application timeline."
                      : "Nothing was sent automatically. Open your email app or the organizer portal to finish — the packet is saved either way."}
                  </p>
                </>
              )}
        </div>
      </Modal>
    </>
  );
}
