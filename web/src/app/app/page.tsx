import Link from "next/link";
import { cache } from "react";
import { after } from "next/server";
import {
  ArrowRight,
  Bot,
  CalendarClock,
  CheckCircle2,
  Compass,
  FileCheck2,
  MapPin,
  Radar,
  Send,
  Sparkles,
  Timer,
  TrendingUp,
} from "lucide-react";
import { ApplyButton } from "@/components/apply-button";
import { RunSweepButton } from "@/components/run-sweep";
import { Badge, Panel, Progress, ScoreRing, Sparkline, StatCard } from "@/components/ui";
import { requireAuth } from "@/lib/auth";
import { getAgents, getDashboard, getRuns, getSettings } from "@/lib/data";
import { runScan } from "@/lib/scan";
import { daysUntil, feeAmount, formatDate, money, relativeTime, statusLabel } from "@/lib/format";

export const dynamic = "force-dynamic";

const CADENCE_LABEL = { hourly: "every hour", daily: "daily", weekly: "weekly" } as const;

/**
 * One clock read per request. The greeting, the 7-day series and the autopilot
 * due-check have to agree on "now", and reading it once keeps render pure.
 */
const requestNow = cache(() => Date.now());

function statusTone(status: string): "signal" | "amber" | "cyan" | "rose" | "neutral" {
  if (["accepted", "paid", "submitted"].includes(status)) return "signal";
  if (["ready", "reviewing", "applied"].includes(status)) return "amber";
  if (["declined", "skipped"].includes(status)) return "rose";
  return "neutral";
}

export default async function DashboardPage() {
  const auth = await requireAuth();
  const [dashboard, agents, settings, runs] = await Promise.all([
    getDashboard(auth.workspace.id),
    getAgents(auth.workspace.id),
    getSettings(auth.workspace.id),
    getRuns(auth.workspace.id, 4),
  ]);

  const { totals, coverage, series, recent, deadlines, applications, pipeline } = dashboard;
  const now = requestNow();
  const scouts = agents.filter((a) => a.role === "scout");
  const specialists = agents.filter((a) => a.role !== "scout");
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now - (6 - i) * 86_400_000);
    const key = d.toISOString().slice(0, 10);
    return series.find((s) => s.day === key)?.n ?? 0;
  });
  const firstName = auth.user.name.split(" ")[0];
  const hour = new Date(now).getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const gaCoverage = coverage.find((c) => c.state === "GA");
  const flCoverage = coverage.find((c) => c.state === "FL");
  const autopilot = settings?.autopilot;
  const cadence = autopilot?.cadence ?? "daily";
  const lastRunTime = dashboard.lastRun?.started_at
    ? new Date(dashboard.lastRun.started_at).getTime()
    : 0;
  const nextSweep = lastRunTime
    ? new Date(lastRunTime + (cadence === "hourly" ? 3_600_000 : cadence === "weekly" ? 604_800_000 : 86_400_000))
    : null;
  const appliedCount = applications.length;

  // Autopilot: if a sweep is due and the fleet is idle, run it after this response.
  const cadenceMs =
    cadence === "hourly" ? 3_600_000 : cadence === "weekly" ? 604_800_000 : 86_400_000;
  const dueForSweep =
    autopilot?.enabled &&
    scouts.length > 0 &&
    (!lastRunTime || now - lastRunTime > cadenceMs);
  if (dueForSweep) {
    const sweepAgent = scouts[0];
    after(async () => {
      try {
        await runScan(auth.workspace.id, {
          agentId: sweepAgent.id,
          trigger: "autopilot",
          maxCounties: 3,
        });
      } catch (err) {
        console.error("autopilot sweep failed", err);
      }
    });
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="eyebrow">Command center · {new Date(now).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</p>
          <h1 className="mt-1.5 text-[26px] font-medium tracking-[-0.03em] sm:text-[30px]">
            {greeting}, {firstName}.
          </h1>
          <p className="mt-1 text-[12.5px] text-mist">
            <span className="text-paper">{totals.leads.toLocaleString()}</span> opportunities across{" "}
            <span className="text-paper">{totals.countiesWithLeads}</span> counties ·{" "}
            {totals.newLeads} awaiting review · last sweep {relativeTime(dashboard.lastRun?.started_at)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/app/opportunities" className="btn">
            <Compass size={14} /> Browse feed
          </Link>
          <RunSweepButton label="Run live sweep" />
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Live opportunities"
          value={totals.leads.toLocaleString()}
          sub={`${totals.newLeads} new · ${totals.saved} saved`}
          icon={<Radar size={15} />}
        />
        <StatCard
          label="Verified by desk"
          value={totals.verified.toLocaleString()}
          sub={`${Math.round((totals.verified / Math.max(1, totals.leads)) * 100)}% of the feed`}
          icon={<FileCheck2 size={15} />}
          accent="cyan"
        />
        <StatCard
          label="Counties covered"
          value={`${totals.countiesWithLeads}`}
          sub={`of 226 in GA + FL`}
          icon={<MapPin size={15} />}
          accent="plain"
        />
        <StatCard
          label="Applications in motion"
          value={totals.applications}
          sub={`${totals.submitted} filed · ${totals.deadlines} due in 30d`}
          icon={<Send size={15} />}
          accent="amber"
        />
      </div>

      {/* The explicit one-column track keeps a long unbreakable title from widening
          the page on a phone, where the grid is still single-column. */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.62fr_1fr]">
        <div className="space-y-4">
          <Panel
            title="County coverage"
            subtitle="Coverage is tracked per county, not per state."
            action={
              <Link href="/app/counties" className="btn btn-ghost btn-sm gap-1">
                Open grid <ArrowRight size={12} />
              </Link>
            }
          >
            <div className="grid gap-4 sm:grid-cols-2">
              {[
                { code: "GA", label: "Georgia", data: gaCoverage, total: 159 },
                { code: "FL", label: "Florida", data: flCoverage, total: 67 },
              ].map(({ code, label, data, total }) => {
                const withLeads = Number(data?.leads ?? 0);
                const scanned = Number(data?.scanned ?? 0);
                return (
                  <div key={code} className="rounded-lg bg-[#080d11] p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2 text-[12px] font-medium">
                        <span className="font-mono text-[10px] text-signal">{code}</span> {label}
                      </span>
                      <span className="font-mono text-[11px] text-mist">{withLeads}/{total}</span>
                    </div>
                    <div className="mt-2.5">
                      <Progress value={withLeads} max={total} />
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[10px] text-mist">
                      <span>{scanned} counties swept</span>
                      <span>{withLeads ? Math.round((withLeads / total) * 100) : 0}% with leads</span>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-4 rounded-lg bg-[#080d11] px-3.5 py-2.5">
              <p className="text-[11px] text-mist">Discovery velocity · last 7 days</p>
              <div className="mt-1 flex items-end justify-between gap-3">
                <p className="text-[13px] font-semibold text-paper">
                  {days.reduce((a, b) => a + b, 0)} leads added
                </p>
                <Sparkline data={days} width={140} height={38} />
              </div>
            </div>
          </Panel>

          <Panel
            title="Agent fleet"
            subtitle="Six scout cells hold the county grid; three desks handle verification, enrichment and filing."
            action={
              <Link href="/app/agents" className="btn btn-ghost btn-sm gap-1">
                Console <ArrowRight size={12} />
              </Link>
            }
            pad={false}
          >
            <div className="divide-y divide-line">
              {scouts.map((agent) => {
                const stats = JSON.parse(agent.stats_json || "{}") as { found?: number; verified?: number; runs?: number };
                return (
                  <div key={agent.id} className="flex items-center gap-3 px-4 py-2.5">
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        agent.status === "running"
                          ? "bg-amber pulse-dot"
                          : agent.status === "error"
                            ? "bg-rose"
                            : "bg-signal"
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] font-medium">{agent.name}</p>
                      <p className="truncate text-[10px] text-mist">
                        {agent.region} · {JSON.parse(agent.counties_json || "[]").length} counties
                      </p>
                    </div>
                    <div className="hidden text-right sm:block">
                      <p className="font-mono text-[11px] text-paper">{stats.found ?? 0}</p>
                      <p className="text-[10px] uppercase tracking-wider text-mist-dim">found</p>
                    </div>
                    <div className="w-20 text-right">
                      <p className="text-[10.5px] text-mist">{relativeTime(agent.last_run_at)}</p>
                      <p className="text-[10px] uppercase tracking-wider text-mist-dim">last run</p>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-line bg-[#090e12] px-4 py-2.5">
              {specialists.map((agent) => (
                <span key={agent.id} className="chip">
                  <Bot size={10} className="text-cyan" /> {agent.name}
                </span>
              ))}
            </div>
          </Panel>

          <Panel
            title="Newest discoveries"
            subtitle="Fresh additions from the scout cells and screening desk."
            action={
              <Link href="/app/opportunities?sort=discovered" className="btn btn-ghost btn-sm gap-1">
                View all <ArrowRight size={12} />
              </Link>
            }
            pad={false}
          >
            <div className="divide-y divide-line">
              {recent.map((row) => {
                const meta = [
                  row.city,
                  row.county ? `${row.county} County` : null,
                  row.state,
                  row.event_date ? formatDate(row.event_date) : null,
                ]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <div key={row.id} className="flex items-center gap-3 px-4 py-2.5">
                    <ScoreRing score={row.relevance} />
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/app/opportunities/${row.id}`}
                        className="block truncate text-[12px] font-medium hover:text-signal"
                      >
                        {row.title}
                      </Link>
                      <p className="mt-1 truncate text-[10px] text-mist-dim">{meta}</p>
                    </div>
                    <Badge tone={row.verified ? "neutral" : "amber"}>
                      {row.verified ? <><CheckCircle2 size={10} /> verified</> : "unverified"}
                    </Badge>
                    <span
                      title={row.fee ? money(row.fee) : undefined}
                      className="hidden w-16 truncate text-right font-mono text-[10.5px] text-mist sm:block"
                    >
                      {row.fee ? feeAmount(row.fee) : null}
                    </span>
                  </div>
                );
              })}
            </div>
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel
            title="Autopilot"
            subtitle={autopilot?.enabled ? `Sweeping ${CADENCE_LABEL[cadence]}` : "Paused — manual sweeps only"}
            action={
              <Link href="/app/settings?tab=autopilot" className="btn btn-ghost btn-sm">
                Configure
              </Link>
            }
          >
            <div className="flex items-center justify-between rounded-lg bg-[#080d11] p-3">
              <div className="flex items-center gap-2">
                <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${autopilot?.enabled ? "bg-signal/10 text-signal" : "bg-[#17212a] text-mist"}`}>
                  <Sparkles size={15} />
                </span>
                <div>
                  <p className="text-[12px] font-medium">
                    {autopilot?.enabled ? "Autopilot active" : "Autopilot paused"}
                  </p>
                  <p className="text-[10px] text-mist">
                    {nextSweep && autopilot?.enabled
                      ? `Next sweep ${relativeTime(nextSweep.toISOString()).replace(" ago", "")}`
                      : "Runs only when you trigger a sweep"}
                  </p>
                </div>
              </div>
              <span className={`h-2 w-2 rounded-full ${autopilot?.enabled ? "bg-signal pulse-dot" : "bg-[#2a3843]"}`} />
            </div>
            <dl className="mt-3 space-y-1.5 text-[11px]">
              <div className="flex justify-between"><dt className="text-mist">Minimum relevance</dt><dd className="font-mono">{autopilot?.minRelevance ?? 55}</dd></div>
              <div className="flex justify-between"><dt className="text-mist">Watch grid</dt><dd className="font-mono">{settings?.scan.states.join(" + ") ?? "GA + FL"}</dd></div>
              <div className="flex justify-between"><dt className="text-mist">Deadline alerts</dt><dd className="font-mono">{settings?.alerts.enabled ? `${settings.alerts.daysBefore}d` : "off"}</dd></div>
            </dl>
            <div className="mt-3">
              <RunSweepButton label="Run a sweep now" className="btn btn-primary btn-sm w-full" />
            </div>
          </Panel>

          <Panel
            title="Deadline radar"
            subtitle="Application deadlines inside the next 45 days."
            action={<Timer size={14} className="text-amber" />}
            pad={false}
          >
            {deadlines.length === 0 ? (
              <p className="px-4 py-6 text-center text-[11.5px] text-mist">
                No dated application deadlines on file. As agents enrich leads, deadlines land here.
              </p>
            ) : (
              <div className="divide-y divide-line">
                {deadlines.map((row) => {
                  const left = daysUntil(row.deadline) ?? 0;
                  return (
                    <div key={row.id} className="px-4 py-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <Link href={`/app/opportunities/${row.id}`} className="min-w-0 flex-1 truncate text-[11.5px] font-medium hover:text-signal">
                          {row.title}
                        </Link>
                        <span className={`shrink-0 font-mono text-[10px] ${left <= 7 ? "text-rose" : left <= 14 ? "text-amber" : "text-mist"}`}>
                          {left}d left
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between">
                        <p className="text-[10px] text-mist">
                          {row.city || row.county}, {row.state} · due {formatDate(row.deadline)}
                        </p>
                        <ApplyButton
                          eventId={row.id}
                          title={row.title}
                          registrationUrl={row.registration_url || row.url}
                          label="Apply"
                          className="btn btn-sm"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>

          <Panel
            title="Applications in motion"
            subtitle={`${appliedCount} recent packets`}
            action={
              <Link href="/app/applications" className="btn btn-ghost btn-sm gap-1">
                Pipeline <ArrowRight size={12} />
              </Link>
            }
            pad={false}
          >
            {applications.length === 0 ? (
              <div className="px-4 py-6 text-center">
                <p className="text-[11.5px] text-mist">
                  Nothing filed yet. Open an opportunity and use <span className="text-signal">Apply in one tap</span>.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-line">
                {applications.map((app) => (
                  <div key={app.id} className="flex items-center gap-2 px-4 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[11.5px] font-medium">{app.event_title}</span>
                      <span className="block truncate text-[10px] text-mist">
                        {app.event_city || "—"} · {relativeTime(app.created_at)}
                      </span>
                    </span>
                    <Badge tone={statusTone(app.status)}>{statusLabel(app.status)}</Badge>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <div className="card p-4">
            <div className="flex items-center gap-2 text-[11.5px] font-medium">
              <CalendarClock size={14} className="text-cyan" /> Pipeline snapshot
            </div>
            <div className="mt-3 space-y-2">
              {["new", "reviewing", "applied", "accepted"].map((status) => {
                const value = pipeline.find((p) => p.status === status)?.n ?? 0;
                return (
                  <div key={status} className="flex items-center gap-2">
                    <span className="w-20 text-[10px] capitalize text-mist">{statusLabel(status)}</span>
                    <div className="flex-1"><Progress value={Number(value)} max={Math.max(1, totals.leads)} tone={status === "accepted" ? "signal" : status === "applied" ? "cyan" : "amber"} /></div>
                    <span className="w-8 text-right font-mono text-[10px] text-mist">{value}</span>
                  </div>
                );
              })}
            </div>
            <div className="mt-3 flex items-center gap-1.5 border-t border-line pt-2.5 text-[10px] text-mist-dim">
              <TrendingUp size={11} className="text-signal" /> {runs.length} recent fleet runs logged
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
