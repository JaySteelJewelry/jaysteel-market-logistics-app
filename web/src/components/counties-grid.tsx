"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { relativeTime } from "@/lib/format";

export interface CountyRow {
  fips: string;
  state: string;
  name: string;
  leads: number;
  verified: number;
  applied: number;
  last_scanned_at: string | null;
}

export function CountiesGrid({ rows }: { rows: CountyRow[] }) {
  const [state, setState] = useState<"all" | "GA" | "FL">("all");
  const [query, setQuery] = useState("");
  const [onlyWithLeads, setOnlyWithLeads] = useState(false);

  const filtered = useMemo(
    () =>
      rows.filter((row) => {
        if (state !== "all" && row.state !== state) return false;
        if (onlyWithLeads && row.leads === 0) return false;
        if (query && !`${row.name} ${row.state}`.toLowerCase().includes(query.toLowerCase())) return false;
        return true;
      }),
    [rows, state, query, onlyWithLeads],
  );

  return (
    <div>
      <div className="card mb-3 flex flex-wrap items-center gap-2 p-3">
        <div className="relative min-w-[180px] flex-1">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-mist" />
          <input
            className="input pl-8"
            placeholder="Find a county…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Find a county"
          />
        </div>
        <div className="flex rounded-lg border border-line p-0.5">
          {(["all", "GA", "FL"] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setState(value)}
              className={`rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                state === value ? "bg-signal/15 text-signal" : "text-mist hover:text-paper"
              }`}
            >
              {value === "all" ? "Both" : value}
            </button>
          ))}
        </div>
        <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-line px-2.5 py-2 text-[11px] text-mist">
          <input
            type="checkbox"
            checked={onlyWithLeads}
            onChange={(event) => setOnlyWithLeads(event.target.checked)}
            className="h-3.5 w-3.5 accent-[#ccf75e]"
          />
          Only counties with leads
        </label>
        <span className="ml-auto font-mono text-[10.5px] text-mist">
          {filtered.length} / {rows.length} counties
        </span>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {filtered.map((row) => {
          const sweep = row.last_scanned_at;
          return (
            <Link
              key={row.fips}
              href={`/app/opportunities?county=${encodeURIComponent(row.name)}&state=${row.state}`}
              className="card group relative overflow-hidden p-3 transition-colors hover:border-[#2d404d]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[12.5px] font-medium group-hover:text-signal">
                    {row.name} County
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.14em] text-mist-dim">
                    {row.state} · {row.fips}
                  </p>
                </div>
                <span
                  className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${
                    row.leads > 0 ? "bg-signal" : sweep ? "bg-cyan/70" : "bg-[#2a3843]"
                  }`}
                />
              </div>
              <div className="mt-3 flex items-end justify-between">
                <div className="flex gap-4">
                  <div>
                    <p className="font-mono text-[18px] leading-none text-paper">{row.leads}</p>
                    <p className="mt-1 text-[10px] uppercase tracking-wider text-mist-dim">leads</p>
                  </div>
                  <div>
                    <p className="font-mono text-[18px] leading-none text-cyan">{row.verified}</p>
                    <p className="mt-1 text-[10px] uppercase tracking-wider text-mist-dim">verified</p>
                  </div>
                  <div>
                    <p className="font-mono text-[18px] leading-none text-amber">{row.applied}</p>
                    <p className="mt-1 text-[10px] uppercase tracking-wider text-mist-dim">applied</p>
                  </div>
                </div>
                <span className="text-right text-[10px] leading-tight text-mist-dim">
                  {sweep ? <>swept<br />{relativeTime(sweep)}</> : <>not yet<br />swept</>}
                </span>
              </div>
              <div className="mt-2.5 h-0.5 w-full overflow-hidden rounded-full bg-[#18232c]">
                <div
                  className="h-full rounded-full bg-signal/80"
                  style={{ width: `${Math.min(100, (row.leads / 25) * 100)}%` }}
                />
              </div>
            </Link>
          );
        })}
      </div>

      {filtered.length === 0 && (
        <div className="card p-8 text-center">
          <p className="text-[13px] font-medium">No counties match</p>
          <p className="mt-1 text-[11.5px] text-mist">Clear the search or the &ldquo;with leads&rdquo; filter.</p>
        </div>
      )}
    </div>
  );
}
