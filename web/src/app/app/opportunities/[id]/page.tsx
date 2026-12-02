import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  Clock3,
  ExternalLink,
  Mail,
  MapPin,
  Sparkles,
  Wallet,
} from "lucide-react";
import { ApplyButton } from "@/components/apply-button";
import { LeadActions } from "@/components/lead-actions";
import { LeadNotes } from "@/components/lead-notes";
import { Badge, Panel, Progress, ScoreRing } from "@/components/ui";
import { requireAuth } from "@/lib/auth";
import { getOpportunity, getVendorProfile } from "@/lib/data";
import { daysUntil, formatDate, formatDateLong, money, relativeTime, statusLabel } from "@/lib/format";
import type { VendorProfile } from "@/lib/types";

export const dynamic = "force-dynamic";

/** A full URL wraps into an unreadable block on a phone; the host identifies the source. */
function hostLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url.slice(0, 60);
  }
}

/** Scanner notes ride inside the source string ("… search, Nov 2026 (unverified: …)"); the badge says that already. */
function sourceLabel(source: string): string {
  return source.replace(/\s*\([^)]*\)\s*$/, "") || source;
}

function completeness(profile: VendorProfile | null): number {
  if (!profile) return 0;
  const keys: (keyof VendorProfile)[] = ["businessName", "contactName", "email", "phone", "category", "products", "booth", "insurance", "pitch"];
  return Math.round((keys.filter((k) => String(profile[k] ?? "").trim().length > 1).length / keys.length) * 100);
}

export default async function OpportunityDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const auth = await requireAuth();
  const { id } = await params;
  const [opportunity, profile] = await Promise.all([
    getOpportunity(auth.workspace.id, id),
    getVendorProfile(auth.workspace.id),
  ]);
  if (!opportunity) notFound();

  const complete = completeness(profile);
  const deadlineIn = daysUntil(opportunity.deadline);
  // Everything a vendor scans for belongs in the header — place, dates, fee,
  // deadline — so nothing below repeats it. A venue only joins the place line when
  // it is not simply the city again.
  const venue =
    opportunity.location &&
    (!opportunity.city || !opportunity.location.toLowerCase().includes(opportunity.city.toLowerCase()))
      ? opportunity.location
      : null;
  const where = [
    venue,
    opportunity.city,
    opportunity.county ? `${opportunity.county} County` : null,
    opportunity.state,
  ]
    .filter(Boolean)
    .join(", ");
  const when = opportunity.event_date ? formatDateLong(opportunity.event_date) : "Date to be confirmed";
  const dates =
    opportunity.event_date && opportunity.end_date
      ? `${when} – ${formatDateLong(opportunity.end_date)}`
      : when;
  const agentName = opportunity.agent_id?.split("_").slice(-1)[0] ?? null;
  const seen = relativeTime(opportunity.discovered_at);
  const updated = relativeTime(opportunity.updated_at);

  return (
    <div className="space-y-4">
      <Link href="/app/opportunities" className="inline-flex items-center gap-1.5 text-[11px] text-mist hover:text-paper">
        <ArrowLeft size={12} /> Back to the feed
      </Link>

      <header className="card p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between sm:gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              {opportunity.verified ? (
                <Badge tone="signal"><CheckCircle2 size={10} /> verified by desk</Badge>
              ) : (
                <Badge tone="amber">unverified lead</Badge>
              )}
              <span className="chip capitalize">{opportunity.category}</span>
              <span className="chip">{opportunity.state}</span>
              {opportunity.applied_at && <Badge tone="cyan">{statusLabel(opportunity.status)}</Badge>}
              {opportunity.source_type === "curated" && <Badge tone="neutral">curated</Badge>}
            </div>
            <h1 className="mt-2 text-[20px] font-medium leading-tight tracking-[-0.025em] sm:text-[28px]">
              {opportunity.title}
            </h1>
            <p className="mt-1 text-[12px] text-mist">
              {opportunity.org || opportunity.source || "Organizer not listed"}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-mist">
              {where && (
                <span className="flex items-center gap-1.5"><MapPin size={11} /> {where}</span>
              )}
              <span className="flex items-center gap-1.5"><CalendarDays size={11} /> {dates}</span>
              {opportunity.fee && (
                <span className="flex items-center gap-1.5"><Wallet size={11} /> {money(opportunity.fee)}</span>
              )}
              {opportunity.time && <span className="flex items-center gap-1.5"><Clock3 size={11} /> {opportunity.time}</span>}
            </div>
          </div>
          {/* Phones get their own row for the score and the row actions, so the
              badges and the title keep the full width. */}
          <div className="flex items-center justify-between gap-2 sm:flex-col sm:items-end">
            <div className="flex items-center gap-2">
              <ScoreRing score={opportunity.relevance} />
              <span className="text-[10px] leading-tight text-mist">relevance<br />score</span>
            </div>
            <LeadActions id={opportunity.id} saved={opportunity.saved === 1} status={opportunity.status} showReview />
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <ApplyButton
            eventId={opportunity.id}
            title={opportunity.title}
            registrationUrl={opportunity.registration_url || opportunity.url}
            className="btn btn-primary"
            label="Apply in one tap"
          />
          {(opportunity.registration_url || opportunity.url) && (
            <a
              href={opportunity.registration_url || opportunity.url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn gap-1.5"
            >
              <ExternalLink size={13} /> Organizer page
            </a>
          )}
          {opportunity.email && (
            <a href={`mailto:${opportunity.email}`} className="btn gap-1.5">
              <Mail size={13} /> {opportunity.email}
            </a>
          )}
          {deadlineIn !== null && (
            <span className={`chip ${deadlineIn <= 7 ? "chip-rose" : deadlineIn <= 21 ? "chip-amber" : "chip-cyan"}`}>
              {deadlineIn < 0 ? "deadline passed" : `${deadlineIn} days to apply`} · {formatDate(opportunity.deadline)}
            </span>
          )}
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-[1.55fr_1fr]">
        <div className="space-y-4">
          {/* Provenance only: the verified state, the source it came from and how
              fresh it is — the badge in the header already says whether to trust it. */}
          <Panel
            title="Source"
            subtitle={opportunity.verified ? `Confirmed ${relativeTime(opportunity.verified_at)}` : "Awaiting a clean verification pass"}
          >
            <p className="text-[11.5px] text-paper">{sourceLabel(opportunity.source || "Legacy scanner")}</p>
            {opportunity.url && (
              <a
                href={opportunity.url}
                target="_blank"
                rel="noopener noreferrer"
                title={opportunity.url}
                className="mt-1 inline-flex items-center gap-1 text-[10.5px] link"
              >
                {hostLabel(opportunity.url)} <ArrowUpRight size={10} className="shrink-0" />
              </a>
            )}
            <p className="mt-2 text-[10px] text-mist-dim">
              {seen === updated ? `Seen ${seen}` : `First seen ${seen} · updated ${updated}`}
              {agentName && ` · found by ${agentName}`}
            </p>
            {!opportunity.verified && (
              <p className="mt-2 text-[10px] leading-relaxed text-mist-dim">
                Apply still works — confirm the date and fee with the organizer first.
              </p>
            )}
          </Panel>

          <Panel title="Working notes" subtitle="Private to your workspace.">
            <LeadNotes id={opportunity.id} initial={opportunity.notes} />
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel title="Application packet">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-mist">Profile completeness</span>
              <span className="font-mono text-paper">{complete}%</span>
            </div>
            <div className="mt-2"><Progress value={complete} max={100} tone={complete >= 80 ? "signal" : "amber"} /></div>
            {complete < 100 && (
              <p className="mt-2 text-[10.5px] leading-relaxed text-mist">
                Missing profile fields make organizers ask follow-up questions.{" "}
                <Link href="/app/settings?tab=vendor" className="link">Finish your profile</Link>
              </p>
            )}
            <p className="mt-3 flex items-start gap-1.5 text-[10.5px] leading-relaxed text-mist">
              <Sparkles size={11} className="mt-0.5 shrink-0 text-signal" />
              Carries your pitch, products, booth needs, insurance and license details, and emails
              the organizer when a contact is on file.
            </p>
            <div className="mt-3">
              <ApplyButton
                eventId={opportunity.id}
                title={opportunity.title}
                registrationUrl={opportunity.registration_url || opportunity.url}
                className="btn btn-primary w-full"
                label={complete >= 80 ? "Apply in one tap" : "Prepare packet"}
              />
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-mist-dim">
              The last send is always visible. Nothing is paid on your behalf.
            </p>
          </Panel>
        </div>
      </div>
    </div>
  );
}
