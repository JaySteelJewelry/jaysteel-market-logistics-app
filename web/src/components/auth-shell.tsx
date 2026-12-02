import Link from "next/link";
import { ArrowLeft, CheckCircle2, Radar } from "lucide-react";
import { Wordmark } from "@/components/brand";

export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.02fr_1fr]">
      <aside className="relative hidden overflow-hidden border-r border-line bg-[#080c10] p-10 lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute inset-0 bg-radial-signal opacity-60" />
        <div className="pointer-events-none absolute inset-0 bg-grid opacity-[0.3]" />
        <div className="relative">
          <Link href="/"><Wordmark /></Link>
        </div>
        <div className="relative max-w-md">
          <p className="eyebrow">For market vendors</p>
          <h2 className="mt-3 text-[34px] font-medium leading-[1.08] tracking-[-0.03em]">
            Your next market is{" "}
            <span className="display italic text-signal">already on the calendar.</span>
          </h2>
          <p className="mt-4 text-[12.5px] leading-relaxed text-mist">
            VendorScout keeps a live map of vendor programs across 226 counties, screens
            each one against the organizer, and handles the application paperwork.
          </p>
          <ul className="mt-7 space-y-2.5">
            {[
              "159 Georgia + 67 Florida counties, watched continuously",
              "Verified fees, deadlines and registration links",
              "One-tap packets built from your vendor profile",
              "Autopilot sweeps with a full audit trail",
            ].map((line) => (
              <li key={line} className="flex items-start gap-2 text-[12px] text-mist">
                <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-signal" />
                {line}
              </li>
            ))}
          </ul>
        </div>
        <div className="relative flex items-center gap-3 rounded-xl border border-line bg-[#0a0f14]/80 p-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-signal/10 text-signal">
            <Radar size={15} />
          </span>
          <div>
            <p className="text-[11px] text-paper">Fleet status · operational</p>
            <p className="text-[10px] text-mist">9 agents · GA + FL watch grid</p>
          </div>
          <span className="ml-auto h-1.5 w-1.5 rounded-full bg-signal pulse-dot" />
        </div>
      </aside>

      <main className="flex min-h-screen flex-col">
        <div className="flex items-center justify-between px-5 py-4 lg:px-8">
          <Link href="/" className="lg:hidden"><Wordmark compact /></Link>
          <Link href="/" className="btn btn-ghost btn-sm ml-auto gap-1.5">
            <ArrowLeft size={13} /> Back
          </Link>
        </div>
        <div className="flex flex-1 items-center justify-center px-5 pb-10 pt-2">
          <div className="w-full max-w-[400px]">
            <p className="eyebrow">Workspace access</p>
            <h1 className="mt-2 text-[28px] font-medium tracking-[-0.03em]">{title}</h1>
            <p className="mt-2 text-[12.5px] leading-relaxed text-mist">{subtitle}</p>
            <div className="mt-7">{children}</div>
          </div>
        </div>
      </main>
    </div>
  );
}
