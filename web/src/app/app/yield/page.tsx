import { CircleSlash, Gauge, ShieldQuestion, TrendingUp } from "lucide-react";
import { SourceParksReset, SourceRetrial } from "@/components/source-retrial";
import { Badge, Panel } from "@/components/ui";
import { requireAuth } from "@/lib/auth";
import { getDiscoveryYield } from "@/lib/data";
import { relativeTime, statusLabel } from "@/lib/format";
import { FAILURE_TTL_HOURS, type PageFailure } from "@/lib/page-windows";

export const dynamic = "force-dynamic";
export const metadata = { title: "Discovery yield" };

const REJECTION_LABEL: Record<string, string> = {
  "below-fit-floor": "Below the fit floor",
  "past-date": "Already happened",
  "not-a-market": "Not a market",
  duplicate: "Duplicate",
  "feed-malformed": "Malformed feed item",
  "feed-no-vendor-intent": "Feed item without vendor intent",
  "search-no-vendor-intent": "Search hit without vendor intent",
  "social-media": "Social post",
  "sitemap-no-vendor-intent": "Sitemap page without vendor intent",
  "sitemap-generic-page": "Generic sitemap page",
  "sitemap-undated": "Undated sitemap page",
  "vendor-portal-no-vendor-intent": "Vendor portal without vendor intent",
  "vendor-portal-undated": "Undated vendor portal",
};

const KIND_LABEL: Record<string, string> = {
  web: "Registry feed",
  sitemap: "City sitemap",
  vendor: "Vendor portal",
};

const SKIP_LABEL: Record<PageFailure, string> = {
  missing: "Gone or not a page",
  blocked: "Refused or bot wall",
  transient: "Timeout or server error",
};

/** Derived from the cache windows, so the board cannot outlive a change to them. */
const SKIP_NOTE: Record<PageFailure, string> = {
  missing: `404, 410 or non-HTML · retried after ${FAILURE_TTL_HOURS.missing} h`,
  blocked: `401, 403, 451 or a challenge · ${FAILURE_TTL_HOURS.blocked} h; a challenge pauses the host`,
  transient: `timeout, 429 or 5xx · ${FAILURE_TTL_HOURS.transient} h; a Retry-After deadline wins`,
};

function per100(leads: number, units: number): string {
  if (!units) return "—";
  return ((leads / units) * 100).toFixed(1);
}

export default async function YieldPage() {
  const auth = await requireAuth();
  const data = await getDiscoveryYield(auth.workspace.id);
  const { totals, channels, runs, sources, parkedSources, rejections, deadSkips } = data;

  const sitemapSources = sources.filter((s) => s.kind === "sitemap");
  const parkedSitemaps = sitemapSources.filter((s) => !s.active);
  const probationSitemaps = sitemapSources.filter(
    (s) => s.active && s.items_found === 0 && s.checks >= 2,
  );
  const worstRejection = rejections[0];

  const cards = [
    {
      label: "Leads kept",
      value: totals.leads,
      sub: `${totals.runs} recent sweeps · ${totals.pages} pages fetched`,
      icon: TrendingUp,
      tone: "text-signal",
    },
    {
      label: "Pages per lead",
      value: totals.leads ? Math.round(totals.pages / totals.leads) : "—",
      sub: `${per100(totals.leads, totals.pages)} leads per 100 pages · ${totals.cacheHits} from cache`,
      icon: Gauge,
      tone: "text-cyan",
    },
    {
      label: "Sitemap yield",
      value: `${totals.sitemapLeads}`,
      sub: `${totals.sitemapPages} pages opened from ${totals.sitemapDocs} sitemaps`,
      icon: ShieldQuestion,
      tone: "text-amber",
    },
    {
      label: "Sitemaps parked",
      value: parkedSitemaps.length,
      sub: `${probationSitemaps.length} on probation · ${sitemapSources.length} registered`,
      icon: CircleSlash,
      tone: "text-rose",
    },
  ];

  return (
    <div className="space-y-4">
      <header>
        <p className="eyebrow">Discovery yield</p>
        <h1 className="mt-1.5 text-[26px] font-medium tracking-[-0.03em]">
          Every channel has to <span className="text-signal">earn its budget.</span>
        </h1>
        <p className="mt-1 max-w-2xl text-[12px] text-mist">
          Leads kept per unit of work, per channel: registry feeds, vendor portals, county
          search and city sitemaps are scored separately. Sources that stay at zero across
          their probation window are parked for this workspace, then re-tried after a cooldown.
        </p>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(({ label, value, sub, icon: Icon, tone }) => (
          <div key={label} className="card p-4">
            <div className="flex items-center justify-between">
              <p className="panel-title">{label}</p>
              <Icon size={14} className={tone} />
            </div>
            <p className={`mt-2 font-mono text-[24px] leading-none ${tone}`}>{value}</p>
            <p className="mt-1.5 text-[10px] text-mist">{sub}</p>
          </div>
        ))}
      </div>

      <Panel
        title="Pages skipped before fetch"
        subtitle="Dead URLs and walled hosts whose remembered failure was reused, so the sweep never fetched them"
      >
        <div className="grid gap-3 sm:grid-cols-3">
          {deadSkips.map((skip) => (
            <div key={skip.kind} className="rounded-lg bg-[#080d11] p-3">
              <p className="font-mono text-[18px] leading-none text-paper">{skip.n}</p>
              <p className="mt-1.5 text-[11px] font-medium">{SKIP_LABEL[skip.kind]}</p>
              <p className="mt-0.5 text-[10px] text-mist">{SKIP_NOTE[skip.kind]}</p>
            </div>
          ))}
        </div>
      </Panel>

      <Panel
        title="Channel scoreboard"
        subtitle="Yield is leads kept per unit of work: a source, a county or a page"
        bodyClass="p-0"
      >
        <div className="divide-y divide-line">
          {channels.map((channel) => (
            <div key={channel.channel} className="px-4 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[12px] font-medium">{channel.channel}</p>
                  <p className="mt-0.5 text-[10px] text-mist">
                    {channel.units} {channel.unit} reviewed
                  </p>
                </div>
                <div className="flex shrink-0 items-baseline gap-5 text-right">
                  <div>
                    <p className="font-mono text-[13px] leading-none text-paper">{channel.leads}</p>
                    <p className="mt-1 text-[10px] uppercase tracking-wider text-mist-dim">leads</p>
                  </div>
                  <div>
                    <p className="font-mono text-[13px] leading-none text-signal">
                      {per100(channel.leads, channel.units)}
                    </p>
                    <p className="mt-1 text-[10px] uppercase tracking-wider text-mist-dim">per 100</p>
                  </div>
                </div>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#1a252e]" aria-hidden="true">
                <div
                  className="h-full rounded-full bg-signal"
                  style={{
                    width: `${Math.min(100, Number(per100(channel.leads, channel.units)) || 0)}%`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Panel title="Recent sweeps" subtitle="Lead split by channel" bodyClass="p-0">
          <div className="max-h-[380px] overflow-y-auto divide-y divide-line">
            {runs.map((run) => (
              <div key={run.id} className="flex items-center gap-3 px-4 py-2.5">
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    run.status === "completed"
                      ? "bg-signal"
                      : run.status === "failed"
                        ? "bg-rose"
                        : "bg-amber"
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] font-medium">{run.agent_name}</p>
                  <p className="text-[10px] text-mist">
                    {relativeTime(run.started_at)} · {run.pages} pages · {run.skipped} screened out
                  </p>
                </div>
                <div className="hidden gap-3 sm:flex">
                  {[
                    ["feed", run.feed],
                    ["vendor", run.vendor],
                    ["search", run.search],
                    ["sitemap", run.sitemap],
                  ].map(([label, value]) => (
                    <div key={String(label)} className="text-right">
                      <p className="font-mono text-[11px] text-paper">{value}</p>
                      <p className="text-[10px] uppercase tracking-wider text-mist-dim">{label}</p>
                    </div>
                  ))}
                </div>
                <Badge tone={run.discovered ? "signal" : "neutral"}>{run.discovered} new</Badge>
              </div>
            ))}
            {runs.length === 0 && (
              <p className="px-4 py-6 text-center text-[11px] text-mist">No sweeps recorded yet.</p>
            )}
          </div>
        </Panel>

        <Panel
          title="Why candidates were rejected"
          subtitle="Across the same sweeps"
          action={
            worstRejection ? (
              <Badge tone="amber">
                top: {REJECTION_LABEL[worstRejection.reason] ?? worstRejection.reason}
              </Badge>
            ) : null
          }
          bodyClass="p-0"
        >
          <div className="divide-y divide-line">
            {rejections.slice(0, 8).map((reason) => {
              const max = rejections[0]?.n || 1;
              return (
                <div key={reason.reason} className="px-4 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-[11px]">
                      {REJECTION_LABEL[reason.reason] ?? reason.reason}
                    </p>
                    <span className="font-mono text-[10.5px] text-mist">{reason.n}</span>
                  </div>
                  <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[#16202a]" aria-hidden="true">
                    <div
                      className="h-full rounded-full bg-amber/70"
                      style={{ width: `${Math.round((reason.n / max) * 100)}%` }}
                    />
                  </div>
                </div>
              );
            })}
            {rejections.length === 0 && (
              <p className="px-4 py-6 text-center text-[11px] text-mist">
                No rejections recorded yet. Run a sweep to populate this board.
              </p>
            )}
          </div>
        </Panel>
      </div>

      <Panel
        title="Source leaderboard"
        subtitle="Lifetime leads per source. Parked sources sit at the bottom."
        bodyClass="p-0"
      >
        <div className="max-h-[420px] overflow-y-auto divide-y divide-line">
          {sources.slice(0, 14).map((source) => {
            const probation = source.kind === "sitemap" && source.active && source.items_found === 0;
            const parked = !source.active;
            return (
              <div key={`${source.kind}:${source.name}`} className="flex items-center gap-2 px-4 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] font-medium">{source.name}</p>
                  <p className="text-[10px] text-mist">
                    {KIND_LABEL[source.kind] ?? source.kind}
                    {source.state ? ` · ${source.state}` : ""} · {source.checks} checks ·{" "}
                    {relativeTime(source.last_checked_at)}
                  </p>
                </div>
                <span className="font-mono text-[12px] text-paper">{source.items_found}</span>
                {parked ? (
                  <Badge tone="rose">parked</Badge>
                ) : probation ? (
                  <Badge tone="amber">probation</Badge>
                ) : (
                  <Badge tone={source.items_found ? "signal" : "neutral"}>
                    {statusLabel(source.last_status ?? "pending")}
                  </Badge>
                )}
              </div>
            );
          })}
        </div>
      </Panel>

      {parkedSources.length > 0 && (
        <Panel
          title="Parked sources"
          subtitle="Parked for this workspace only, after a full probation window. Re-trial resets the counter and rejoins the channel."
          action={
            <div className="flex items-center gap-2">
              <Badge tone="rose">{parkedSources.length} parked</Badge>
              <SourceParksReset count={parkedSources.length} />
            </div>
          }
          bodyClass="p-0"
        >
          <div className="max-h-[320px] overflow-y-auto divide-y divide-line">
            {parkedSources.map((source) => (
              <div key={source.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] font-medium">{source.name}</p>
                  <p className="text-[10px] text-mist">
                    {KIND_LABEL[source.kind] ?? source.kind}
                    {source.state ? ` · ${source.state}` : ""} · {source.checks} sweeps ·{" "}
                    {source.items_found} leads · parked {relativeTime(source.last_checked_at)}
                  </p>
                </div>
                <SourceRetrial sourceId={source.id} name={source.name} />
              </div>
            ))}
          </div>
        </Panel>
      )}

      <div className="card flex flex-wrap items-center gap-3 p-4">
        <ShieldQuestion size={15} className="text-amber" />
        <p className="min-w-0 flex-1 text-[11px] leading-relaxed text-mist">
          <span className="font-medium text-paper">Sitemap channel verdict:</span>{" "}
          {totals.sitemapLeads === 0 && totals.sitemapPages > 0
            ? `${totals.sitemapPages} city pages opened and no leads kept. ${parkedSitemaps.length} sources are parked; the rest are one dry sweep away.`
            : `${totals.sitemapLeads} leads from ${totals.sitemapPages} opened pages across ${totals.sitemapDocs} sitemaps.`}{" "}
          {totals.retrials > 0
            ? `${totals.retrials} parked sources have been re-tried after their cooldown.`
            : "Parked sources are re-tried automatically after 14 days."}{" "}
          Vendor portals ({totals.vendorLeads} leads) and registry feeds keep the budget when it
          dries up.
        </p>
      </div>
    </div>
  );
}
