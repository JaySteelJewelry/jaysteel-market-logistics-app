import Link from "next/link";
import {
  ArrowRight,
  Clock3,
  Download,
  FileSignature,
  Mail,
  Send,
  Sparkles,
  UserRoundPen,
} from "lucide-react";
import { ApplicationActions } from "@/components/application-actions";
import { Badge, EmptyState, Panel, Progress } from "@/components/ui";
import { requireAuth } from "@/lib/auth";
import { getApplications, getVendorProfile } from "@/lib/data";
import { feeLabel, formatDate, money, relativeTime, statusLabel } from "@/lib/format";
import type { VendorProfile } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Applications" };

function completeness(profile: VendorProfile | null): number {
  if (!profile) return 0;
  const keys: (keyof VendorProfile)[] = ["businessName", "contactName", "email", "phone", "category", "products", "booth", "insurance", "pitch"];
  return Math.round((keys.filter((k) => String(profile[k] ?? "").trim().length > 1).length / keys.length) * 100);
}

const GROUPS = [
  { key: "ready", title: "Ready to send", hint: "Packet prepared — no organizer contacted yet.", statuses: ["ready"] },
  { key: "submitted", title: "Submitted", hint: "Sent or filed through a portal.", statuses: ["submitted"] },
  { key: "decided", title: "Decided", hint: "Accepted, declined, paid or withdrawn.", statuses: ["accepted", "declined", "paid", "withdrawn"] },
] as const;

export default async function ApplicationsPage() {
  const auth = await requireAuth();
  const [applications, profile] = await Promise.all([
    getApplications(auth.workspace.id),
    getVendorProfile(auth.workspace.id),
  ]);

  const complete = completeness(profile);
  const sent = applications.filter((a) => ["submitted", "accepted", "paid"].includes(a.status)).length;
  const accepted = applications.filter((a) => ["accepted", "paid"].includes(a.status)).length;
  const responseRate = sent ? Math.round((accepted / sent) * 100) : 0;
  const fees = applications.reduce((sum, app) => {
    const match = String(app.fee || "").match(/(\d+(?:\.\d+)?)/);
    return sum + (match ? Number(match[1]) : 0);
  }, 0);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Applications desk</p>
          <h1 className="mt-1.5 text-[26px] font-medium tracking-[-0.03em]">
            {applications.length} packets, <span className="text-signal">one trail.</span>
          </h1>
          <p className="mt-1 text-[12px] text-mist">
            Every packet is generated from your vendor profile, saved in full, and tracked
            through prepared, submitted and accepted.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/app/settings?tab=vendor" className="btn">
            <UserRoundPen size={13} /> Vendor profile
          </Link>
          <a href="/api/export?type=applications" className="btn">
            <Download size={13} /> Export
          </a>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Packets", applications.length, `${applications.filter((a) => a.status === "ready").length} ready to send`],
          ["Filed", sent, "email or organizer portal"],
          ["Accepted", accepted, `${responseRate}% of filed`],
          ["Fees committed", `$${fees.toLocaleString()}`, "across tracked markets"],
        ].map(([label, value, sub]) => (
          <div key={String(label)} className="card p-4">
            <p className="panel-title">{label}</p>
            <p className="mt-2 font-mono text-[24px] leading-none text-paper">{value}</p>
            <p className="mt-1.5 text-[10px] text-mist">{sub}</p>
          </div>
        ))}
      </div>

      {complete < 80 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber/25 bg-amber/[0.05] px-4 py-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber/10 text-amber">
            <FileSignature size={15} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-medium">Your vendor profile is {complete}% complete</p>
            <p className="mt-0.5 text-[10.5px] text-mist">
              Organizers ask for insurance, products and booth needs. Complete these once and
              every packet is ready.
            </p>
          </div>
          <Link href="/app/settings?tab=vendor" className="btn btn-sm btn-primary">
            Finish profile <ArrowRight size={11} />
          </Link>
        </div>
      )}

      <div className="grid gap-3 lg:grid-cols-3">
        {GROUPS.map((group) => {
          const rows = applications.filter((app) => (group.statuses as readonly string[]).includes(app.status));
          return (
            <Panel
              key={group.key}
              title={group.title}
              subtitle={group.hint}
              action={<span className="chip">{rows.length}</span>}
              bodyClass="p-2.5"
            >
              <div className="space-y-2">
                {rows.length === 0 && (
                  <EmptyState
                    title={`No ${group.title.toLowerCase()} packets`}
                    body={
                      group.key === "ready"
                        ? "Tap Apply in one tap on any opportunity to prepare one."
                        : undefined
                    }
                  />
                )}
                {rows.map((app) => (
                  <article key={app.id} className="rounded-xl border border-line bg-[#090e12] p-3">
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        href={`/app/opportunities/${app.event_id}`}
                        className="min-w-0 flex-1 text-[11.5px] font-medium leading-snug hover:text-signal"
                      >
                        {app.event_title}
                      </Link>
                      <Badge
                        tone={
                          app.status === "accepted" || app.status === "paid"
                            ? "signal"
                            : app.status === "declined"
                              ? "rose"
                              : app.status === "submitted"
                                ? "cyan"
                                : "amber"
                        }
                      >
                        {statusLabel(app.status)}
                      </Badge>
                    </div>
                    <p className="mt-1 text-[10px] text-mist">
                      {app.event_city || app.event_county || "—"}, {app.event_state}
                      {app.event_date ? ` · ${formatDate(app.event_date)}` : ""}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-mist-dim">
                      <span className="flex items-center gap-1"><Clock3 size={9} /> {relativeTime(app.created_at)}</span>
                      {app.fee && (
                        <span className="max-w-[130px] truncate" title={money(app.fee)}>
                          {feeLabel(app.fee)}
                        </span>
                      )}
                      <span className="flex items-center gap-1 capitalize">{app.channel === "email" ? <Mail size={9} /> : <Send size={9} />} {app.channel}</span>
                      {app.recipient && <span className="truncate">{app.recipient}</span>}
                    </div>
                    <details className="group mt-2">
                      <summary className="cursor-pointer list-none text-[10px] text-mist hover:text-paper">
                        View packet
                      </summary>
                      <pre className="mt-1.5 max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg border border-line bg-[#070b0e] p-2 font-mono text-[10px] leading-relaxed text-mist">
                        {app.body.slice(0, 1600)}
                      </pre>
                    </details>
                    <div className="mt-2 border-t border-line pt-2">
                      <ApplicationActions id={app.id} status={app.status} />
                    </div>
                  </article>
                ))}
              </div>
            </Panel>
          );
        })}
      </div>

      <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-signal/10 text-signal"><Sparkles size={15} /></span>
          <div>
            <p className="text-[12px] font-medium">How sending works</p>
            <p className="mt-0.5 text-[10.5px] text-mist">
              With organizer email + a connected email provider, VendorScout sends and logs the
              packet. Otherwise it stays &ldquo;ready&rdquo; and opens in your email app. Fees and
              agreements are always yours to sign.
            </p>
          </div>
        </div>
        <div className="min-w-[140px]">
          <p className="mb-1 text-[10px] uppercase tracking-wider text-mist-dim">Profile completeness</p>
          <Progress value={complete} max={100} tone={complete >= 80 ? "signal" : "amber"} />
          <p className="mt-1 text-right font-mono text-[10px] text-mist">{complete}%</p>
        </div>
      </div>
    </div>
  );
}
