import { MapPin, Radar } from "lucide-react";
import { CountiesGrid } from "@/components/counties-grid";
import { RunSweepButton } from "@/components/run-sweep";
import { Progress } from "@/components/ui";
import { requireAuth } from "@/lib/auth";
import { getCounties } from "@/lib/data";

export const dynamic = "force-dynamic";
export const metadata = { title: "County grid" };

export default async function CountiesPage() {
  const auth = await requireAuth();
  const rows = await getCounties(auth.workspace.id, "all");
  const ga = rows.filter((r) => r.state === "GA");
  const fl = rows.filter((r) => r.state === "FL");
  const withLeads = rows.filter((r) => r.leads > 0).length;
  const swept = rows.filter((r) => r.last_scanned_at).length;
  const leads = rows.reduce((sum, r) => sum + r.leads, 0);
  const verified = rows.reduce((sum, r) => sum + r.verified, 0);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">County watch grid</p>
          <h1 className="mt-1.5 text-[26px] font-medium tracking-[-0.03em]">
            All <span className="text-signal">226</span> counties, accounted for.
          </h1>
          <p className="mt-1 text-[12px] text-mist">
            Every Georgia and Florida county has a coverage record. Open one to see its
            opportunities, or run a sweep to push the least-recently-scanned counties forward.
          </p>
        </div>
        <RunSweepButton label="Sweep counties" />
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card p-4">
          <p className="panel-title">Georgia</p>
          <p className="mt-2 font-mono text-[26px] leading-none">{ga.length}</p>
          <div className="mt-2"><Progress value={ga.filter((r) => r.leads).length} max={ga.length} /></div>
          <p className="mt-1.5 text-[10px] text-mist">{ga.filter((r) => r.leads).length} with leads · {ga.reduce((s, r) => s + r.leads, 0)} leads</p>
        </div>
        <div className="card p-4">
          <p className="panel-title">Florida</p>
          <p className="mt-2 font-mono text-[26px] leading-none">{fl.length}</p>
          <div className="mt-2"><Progress value={fl.filter((r) => r.leads).length} max={fl.length} tone="cyan" /></div>
          <p className="mt-1.5 text-[10px] text-mist">{fl.filter((r) => r.leads).length} with leads · {fl.reduce((s, r) => s + r.leads, 0)} leads</p>
        </div>
        <div className="card p-4">
          <p className="panel-title">Counties with leads</p>
          <p className="mt-2 font-mono text-[26px] leading-none text-signal">{withLeads}</p>
          <div className="mt-2"><Progress value={withLeads} max={rows.length} /></div>
          <p className="mt-1.5 text-[10px] text-mist">{Math.round((withLeads / rows.length) * 100)}% of the grid</p>
        </div>
        <div className="card p-4">
          <p className="panel-title">Swept at least once</p>
          <p className="mt-2 font-mono text-[26px] leading-none text-cyan">{swept}</p>
          <div className="mt-2"><Progress value={swept} max={rows.length} tone="cyan" /></div>
          <p className="mt-1.5 text-[10px] text-mist">{leads.toLocaleString()} leads · {verified} verified</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-[#090e12] px-4 py-2.5 text-[10.5px] text-mist">
        <span className="flex items-center gap-1.5"><MapPin size={11} className="text-signal" /> green dot = leads on file</span>
        <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-cyan/70" /> cyan = swept, no leads yet</span>
        <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-[#2a3843]" /> grey = queued</span>
        <span className="ml-auto flex items-center gap-1.5"><Radar size={11} /> autopilot prioritises the oldest sweep</span>
      </div>

      <CountiesGrid rows={rows} />
    </div>
  );
}
