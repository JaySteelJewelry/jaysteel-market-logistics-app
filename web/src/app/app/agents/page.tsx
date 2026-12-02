import {
  Bot,
  CheckCircle2,
  Clock3,
  Cpu,
  FileSearch,
  Gauge,
  Radar,
  ShieldCheck,
  Sparkles,
  Terminal,
} from "lucide-react";
import { RunSweepButton } from "@/components/run-sweep";
import { Badge, Panel, Progress } from "@/components/ui";
import { requireAuth } from "@/lib/auth";
import { getAgents, getRuns, getSettings } from "@/lib/data";
import { latestRun } from "@/lib/scan";
import { relativeTime, statusLabel } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Agent fleet" };

const ROLE_ICON = {
  scout: Radar,
  screener: ShieldCheck,
  enricher: FileSearch,
  applications: Sparkles,
} as const;

export default async function AgentsPage() {
  const auth = await requireAuth();
  const [agents, runs, settings, latest] = await Promise.all([
    getAgents(auth.workspace.id),
    getRuns(auth.workspace.id, 14),
    getSettings(auth.workspace.id),
    latestRun(auth.workspace.id),
  ]);

  const scouts = agents.filter((a) => a.role === "scout");
  const desks = agents.filter((a) => a.role !== "scout");
  const log = latest ? (JSON.parse(latest.log_json || "[]") as { t: string; level: string; agent: string; message: string }[]) : [];
  const stats = latest ? (JSON.parse(latest.stats_json || "{}") as Record<string, number>) : {};
  const running = agents.some((a) => a.status === "running");

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Agent fleet</p>
          <h1 className="mt-1.5 text-[26px] font-medium tracking-[-0.03em]">
            Nine agents. <span className="text-signal">One operating picture.</span>
          </h1>
          <p className="mt-1 max-w-2xl text-[12px] text-mist">
            Scout cells own the county grid. The screening, enrichment and applications desks
            handle everything a lead needs before it reaches you. Autopilot is{" "}
            {settings?.autopilot.enabled ? `on · ${settings.autopilot.cadence}` : "off"}.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`chip ${running ? "chip-amber" : "chip-signal"}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${running ? "bg-amber pulse-dot" : "bg-signal"}`} />
            {running ? "fleet running" : "fleet idle"}
          </span>
          <RunSweepButton label="Dispatch a sweep" />
        </div>
      </header>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {scouts.map((agent) => {
          const Icon = ROLE_ICON[agent.role];
          const agentStats = JSON.parse(agent.stats_json || "{}") as { found?: number; verified?: number; runs?: number };
          const counties = JSON.parse(agent.counties_json || "[]") as string[];
          const status = agent.status;
          return (
            <article key={agent.id} className="card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-signal/20 bg-signal/[0.07] text-signal">
                  <Icon size={15} />
                </span>
                <span className={`chip ${status === "running" ? "chip-amber" : status === "error" ? "chip-rose" : ""}`}>
                  <span className={`h-1 w-1 rounded-full ${status === "running" ? "bg-amber" : status === "error" ? "bg-rose" : "bg-signal"}`} />
                  {statusLabel(status)}
                </span>
              </div>
              <h2 className="mt-3 text-[13.5px] font-semibold">{agent.name}</h2>
              <p className="text-[10.5px] text-mist">{agent.region} · {agent.state}</p>

              <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg border border-line bg-[#090e12] p-2.5">
                {[
                  ["found", agentStats.found ?? 0],
                  ["verified", agentStats.verified ?? 0],
                  ["runs", agentStats.runs ?? 0],
                ].map(([label, value]) => (
                  <div key={String(label)}>
                    <p className="font-mono text-[15px] leading-none text-paper">{value}</p>
                    <p className="mt-1 text-[10px] uppercase tracking-wider text-mist-dim">{label}</p>
                  </div>
                ))}
              </div>

              <div className="mt-2.5 flex items-center justify-between text-[10px] text-mist">
                <span className="flex items-center gap-1"><Clock3 size={10} /> {relativeTime(agent.last_run_at)}</span>
                <span>{counties.length} counties assigned</span>
              </div>
              <div className="mt-3">
                <RunSweepButton
                  agentId={agent.id}
                  label="Sweep this cell"
                  className="btn btn-sm w-full"
                />
              </div>
            </article>
          );
        })}
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        {desks.map((agent) => {
          const Icon = ROLE_ICON[agent.role];
          return (
            <div key={agent.id} className="card flex items-start gap-3 p-4">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-cyan/20 bg-cyan/[0.06] text-cyan">
                <Icon size={15} />
              </span>
              <div className="min-w-0">
                <p className="text-[12.5px] font-semibold">{agent.name}</p>
                <p className="mt-0.5 text-[10.5px] leading-relaxed text-mist">{agent.region}</p>
                <p className="mt-1.5 text-[10px] text-mist-dim">on-demand · {relativeTime(agent.last_run_at)}</p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Panel
          title="Fleet console"
          subtitle={
            latest
              ? `${latest.agent_name} · ${latest.status} · ${latest.started_at.slice(11, 19)} UTC`
              : "No runs yet"
          }
          action={<Terminal size={14} className="text-mist" />}
          bodyClass="p-0"
        >
          <div className="max-h-[360px] overflow-y-auto bg-[#070b0e] p-4 font-mono text-[10.5px] leading-relaxed">
            {log.length === 0 && <p className="text-mist">No console output yet. Dispatch a sweep to see the fleet work.</p>}
            {log.map((entry, i) => (
              <p
                key={i}
                className={`mb-1.5 ${
                  entry.level === "success"
                    ? "text-signal/90"
                    : entry.level === "warn"
                      ? "text-amber/90"
                      : entry.level === "error"
                        ? "text-rose/90"
                        : "text-mist"
                }`}
              >
                <span className="text-mist-dim">{entry.t.slice(11, 19)}</span>{" "}
                <span className="text-cyan/70">[{entry.agent}]</span> {entry.message}
              </p>
            ))}
          </div>
          <div className="grid grid-cols-4 divide-x divide-line border-t border-line bg-[#090d11]">
            {[
              ["counties", stats.countiesScanned ?? 0],
              ["pages", stats.pagesFetched ?? 0],
              ["new", stats.discovered ?? 0],
              ["verified", stats.verified ?? 0],
            ].map(([label, value]) => (
              <div key={String(label)} className="px-3 py-2">
                <p className="text-[10px] uppercase tracking-wider text-mist-dim">{label}</p>
                <p className="mt-0.5 font-mono text-[14px] text-paper">{value}</p>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="Run history" subtitle="Most recent sweeps" bodyClass="p-0">
          <div className="max-h-[420px] overflow-y-auto divide-y divide-line">
            {runs.map((run) => (
              <div key={run.id} className="flex items-center gap-2 px-4 py-2.5">
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${run.status === "completed" ? "bg-signal" : run.status === "failed" ? "bg-rose" : "bg-amber"}`} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] font-medium">{run.agent_name}</p>
                  <p className="text-[10px] text-mist">
                    {run.trigger} · {relativeTime(run.started_at)}
                  </p>
                </div>
                <Badge tone={run.status === "completed" ? "signal" : run.status === "failed" ? "rose" : "amber"}>
                  {statusLabel(run.status)}
                </Badge>
              </div>
            ))}
            {runs.length === 0 && <p className="px-4 py-6 text-center text-[11px] text-mist">No runs logged yet.</p>}
          </div>
        </Panel>
      </div>

      {!process.env.SERPER_API_KEY && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber/25 bg-amber/[0.05] px-4 py-3">
          <Gauge size={15} className="text-amber" />
          <p className="min-w-0 flex-1 text-[11px] leading-relaxed text-mist">
            <span className="font-medium text-paper">County web search is off.</span> Agents are
            crawling the source registry, city sitemaps and organizer pages. Add
            <code className="mx-1 rounded bg-[#0b1116] px-1 font-mono text-[10px]">SERPER_API_KEY</code>
            to search every county on the web each sweep.
          </p>
        </div>
      )}

      <div className="card flex flex-wrap items-center gap-3 p-4">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-signal/10 text-signal">
          <Cpu size={15} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-medium">Deterministic core, optional LLM enrichment</p>
          <p className="mt-0.5 text-[10.5px] leading-relaxed text-mist">
            Extraction and screening run on-device with no per-page API cost. Each sweep
            re-opens unverified organizer pages and promotes the leads that match.
          </p>
        </div>
        <div className="flex items-center gap-2 text-[10px] text-mist">
          <Gauge size={12} className="text-cyan" /> {settings?.autopilot.minRelevance ?? 55} min relevance
        </div>
        <div className="flex items-center gap-2 text-[10px] text-mist">
          <CheckCircle2 size={12} className="text-signal" /> verification on every sweep
        </div>
        <div className="hidden items-center gap-2 text-[10px] text-mist sm:flex">
          <Bot size={12} className="text-signal" /> {agents.length} agents provisioned
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        {[
          ["Coverage progress", agents.filter((a) => a.role === "scout").reduce((sum, a) => sum + (JSON.parse(a.stats_json || "{}").runs ?? 0), 0), 50, "sweeps completed"],
          ["Verification rate", agents.reduce((sum, a) => sum + (JSON.parse(a.stats_json || "{}").verified ?? 0), 0), 50, "leads verified"],
          ["New this cycle", agents.reduce((sum, a) => sum + (JSON.parse(a.stats_json || "{}").found ?? 0), 0), 50, "leads discovered"],
        ].map(([label, value, max, sub]) => (
          <div key={String(label)} className="card p-4">
            <p className="panel-title">{label}</p>
            <p className="mt-2 text-[12px] font-medium">{value} <span className="text-[10px] font-normal text-mist">/ {max} target</span></p>
            <div className="mt-2"><Progress value={Number(value)} max={Number(max)} /></div>
            <p className="mt-1.5 text-[10px] text-mist">{sub}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
