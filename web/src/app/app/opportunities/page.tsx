import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CalendarDays,
  CheckCircle2,
  Download,
  Filter,
  MapPin,
  Search,
} from "lucide-react";
import { ApplyButton } from "@/components/apply-button";
import { LeadActions } from "@/components/lead-actions";
import { Badge, EmptyState, ScoreRing } from "@/components/ui";
import { requireAuth } from "@/lib/auth";
import { getOpportunityFacets, listOpportunities } from "@/lib/data";
import { daysUntil, feeAmount, formatDate, money, statusLabel } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Opportunities" };

type Params = Record<string, string | string[] | undefined>;

function one(params: Params, key: string): string | undefined {
  const value = params[key];
  return typeof value === "string" ? value : undefined;
}

export default async function OpportunitiesPage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  const auth = await requireAuth();
  const params = await searchParams;
  const filters = {
    q: one(params, "q") ?? "",
    state: one(params, "state") ?? "all",
    county: one(params, "county") ?? "",
    category: one(params, "category") ?? "all",
    status: one(params, "status") ?? "all",
    verified: one(params, "verified") ?? "",
    window: one(params, "window") ?? "all",
    // Default to the newest finds. Under the date sort a lead discovered today sits
    // behind every dated event — page 21 or later of a 1,300-row feed — so it was
    // effectively invisible on arrival. Event date sort is still one click away.
    sort: one(params, "sort") ?? "discovered",
    saved: one(params, "saved") === "1" ? "1" : "",
    page: Number(one(params, "page") ?? 1) || 1,
    perPage: 25,
  };

  const [{ rows, total, page, pages }, facets] = await Promise.all([
    listOpportunities(auth.workspace.id, filters),
    getOpportunityFacets(auth.workspace.id),
  ]);

  const buildQuery = (patch: Record<string, string | number>) => {
    const qs = new URLSearchParams();
    Object.entries({ ...filters, ...patch }).forEach(([key, value]) => {
      if (value === "" || value === "all" || value === undefined) return;
      qs.set(key, String(value));
    });
    return `/app/opportunities?${qs.toString()}`;
  };

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Opportunity feed</p>
          <h1 className="mt-1.5 text-[26px] font-medium tracking-[-0.03em]">
            {total.toLocaleString()} vendor opportunities
          </h1>
          <p className="mt-1 text-[12px] text-mist">
            Screened, scored and mapped across Georgia and Florida. Scores combine vendor
            fit, verification, fee clarity and deadline proximity.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={filters.saved ? buildQuery({ saved: "", page: 1 }) : buildQuery({ saved: "1", page: 1 })}
            className={`btn btn-sm ${filters.saved ? "border-signal/30 text-signal" : ""}`}
          >
            <Bookmark size={12} fill={filters.saved ? "currentColor" : "none"} /> Saved
          </Link>
          <a href="/api/export?type=leads" className="btn btn-sm">
            <Download size={12} /> Export CSV
          </a>
        </div>
      </header>

      <form method="GET" action="/app/opportunities" className="card p-3">
        {filters.saved && <input type="hidden" name="saved" value="1" />}
        <div className="grid gap-2 md:grid-cols-[1.4fr_repeat(5,minmax(0,0.6fr))_auto]">
          <div className="relative">
            <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-mist" />
            <input
              name="q"
              defaultValue={filters.q}
              placeholder="Search markets, cities, counties…"
              className="input pl-8"
              aria-label="Search opportunities"
            />
          </div>
          <select name="state" defaultValue={filters.state} className="select" aria-label="State">
            <option value="all">GA + FL</option>
            <option value="GA">Georgia</option>
            <option value="FL">Florida</option>
          </select>
          <select name="category" defaultValue={filters.category} className="select" aria-label="Category">
            <option value="all">Categories</option>
            {facets.categories.map((c) => (
              <option key={c.category} value={c.category}>{c.category} ({c.n})</option>
            ))}
          </select>
          <select name="window" defaultValue={filters.window} className="select" aria-label="Date window">
            <option value="all">Any date</option>
            <option value="30">Next 30 days</option>
            <option value="60">Next 60 days</option>
            <option value="90">Next 90 days</option>
          </select>
          <select name="status" defaultValue={filters.status} className="select" aria-label="Status">
            <option value="all">Any status</option>
            <option value="new">New</option>
            <option value="reviewing">Reviewing</option>
            <option value="applied">Applied</option>
            <option value="accepted">Accepted</option>
            <option value="skipped">Skipped</option>
          </select>
          <select name="verified" defaultValue={filters.verified} className="select" aria-label="Verification">
            <option value="">All leads</option>
            <option value="1">Verified only</option>
          </select>
          <button type="submit" className="btn btn-primary">
            <Filter size={13} /> Filter
          </button>
        </div>
        <input type="hidden" name="sort" value={filters.sort} />
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[10.5px] text-mist">
          <span>Sort:</span>
          {[
            ["date", "Event date"],
            ["discovered", "Newest found"],
            ["relevance", "Best fit"],
            ["fee", "Fee"],
          ].map(([key, label]) => (
            <Link
              key={key}
              href={buildQuery({ sort: key, page: 1 })}
              className={`rounded-full px-2 py-0.5 ${filters.sort === key ? "bg-signal/15 text-signal" : "hover:text-paper"}`}
            >
              {label}
            </Link>
          ))}
          <span className="ml-auto flex items-center gap-1">
            <MapPin size={10} /> {facets.counties.length} counties with leads
          </span>
        </div>
      </form>

      {rows.length === 0 ? (
        <div className="card">
          <EmptyState
            title="No opportunities match that filter"
            body="Try widening the date window or clearing the state filter. Running a sweep also adds fresh leads."
            action={<Link href="/app/opportunities" className="btn btn-sm">Clear filters</Link>}
          />
        </div>
      ) : (
        <>
          {/* Fixed columns: the table is always exactly as wide as its card, so a
              longer city or fee truncates in place instead of starting a sideways
              scroll. It only appears once there is room for five columns; below
              that, cards. */}
          <div className="card hidden overflow-hidden xl:block">
            <table className="table-x table-fixed">
              <colgroup>
                <col className="w-[38%]" />
                <col className="w-[19%]" />
                <col className="w-[15%]" />
                <col className="w-[9%]" />
                <col className="w-[19%]" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">Opportunity</th>
                  <th scope="col">Where</th>
                  <th scope="col">Date</th>
                  <th scope="col">Fee</th>
                  <th scope="col" className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className={row.status === "skipped" ? "bg-[#070b0e]" : ""}>
                    <td>
                      <div className="flex items-start gap-2.5">
                        <ScoreRing score={row.relevance} />
                        <div className="min-w-0 flex-1">
                          <Link
                            href={`/app/opportunities/${row.id}`}
                            className={`block text-[12.5px] font-medium leading-snug hover:text-signal ${
                              row.status === "skipped" ? "text-mist" : ""
                            }`}
                          >
                            {row.title}
                          </Link>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {row.verified ? (
                              <Badge tone="neutral"><CheckCircle2 size={9} /> verified</Badge>
                            ) : (
                              <Badge tone="amber">unverified</Badge>
                            )}
                            <span className="chip capitalize">{row.category}</span>
                            {row.applied_at && <Badge tone="cyan">{statusLabel(row.status)}</Badge>}
                            {row.status === "skipped" ? <Badge tone="neutral">skipped</Badge> : null}
                            {row.saved ? <Badge tone="neutral">saved</Badge> : null}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <p className="truncate text-[12px]">{row.city || (row.county ? `${row.county} County` : row.state)}</p>
                      {row.city ? (
                        <p className="mt-0.5 truncate text-[10px] text-mist-dim">
                          {row.county ? `${row.county} County, ` : ""}{row.state}
                        </p>
                      ) : null}
                    </td>
                    <td>
                      <p className="truncate text-[12px]">{row.event_date ? formatDate(row.event_date) : "Recurring / TBD"}</p>
                      {row.time || row.end_date ? (
                        <p className="mt-0.5 truncate text-[10px] text-mist-dim">
                          {row.time || `to ${formatDate(row.end_date)}`}
                        </p>
                      ) : null}
                    </td>
                    <td>
                      <p
                        className={`truncate text-[12px] ${row.fee ? "" : "text-mist-dim"}`}
                        title={row.fee ? money(row.fee) : undefined}
                      >
                        {row.fee ? feeAmount(row.fee) : "—"}
                      </p>
                      {row.deadline ? (
                        <p className={`mt-0.5 truncate text-[10px] ${(daysUntil(row.deadline) ?? 99) <= 7 ? "text-rose" : "text-mist-dim"}`}>
                          due {formatDate(row.deadline)}
                        </p>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1">
                        <LeadActions id={row.id} saved={row.saved === 1} status={row.status} />
                        <ApplyButton
                          eventId={row.id}
                          title={row.title}
                          registrationUrl={row.registration_url || row.url}
                          label="Apply"
                          className="btn btn-primary btn-sm"
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* compact cards */}
          <div className="grid gap-2 sm:grid-cols-2 xl:hidden">
            {rows.map((row) => (
              <div key={row.id} className={`card p-3.5 ${row.status === "skipped" ? "bg-[#070b0e]" : ""}`}>
                <div className="flex items-start gap-2">
                  <ScoreRing score={row.relevance} />
                  <div className="min-w-0 flex-1">
                    <Link href={`/app/opportunities/${row.id}`} className="block text-[13px] font-medium leading-snug">
                      {row.title}
                    </Link>
                    <p className="mt-1 text-[10.5px] text-mist-dim">
                      {[row.city, row.state].filter(Boolean).join(", ")} ·{" "}
                      {row.event_date ? formatDate(row.event_date) : "TBD"}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      <Badge tone={row.verified ? "neutral" : "amber"}>
                        {row.verified ? "verified" : "unverified"}
                      </Badge>
                      {row.fee ? (
                        <span className="chip" title={money(row.fee)}>{feeAmount(row.fee)}</span>
                      ) : null}
                      {row.status === "skipped" ? <Badge tone="neutral">skipped</Badge> : null}
                    </div>
                  </div>
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-line pt-2.5">
                  <LeadActions id={row.id} saved={row.saved === 1} status={row.status} />
                  <ApplyButton eventId={row.id} title={row.title} registrationUrl={row.registration_url || row.url} />
                </div>
              </div>
            ))}
          </div>

          {/* pagination */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-mist">
            <p>
              Showing {(page - 1) * 25 + 1}–{Math.min(total, page * 25)} of {total.toLocaleString()}
            </p>
            <div className="flex items-center gap-1.5">
              {page > 1 && (
                <Link href={buildQuery({ page: page - 1 })} className="btn btn-sm">
                  <ArrowLeft size={11} /> Prev
                </Link>
              )}
              <span className="px-2 font-mono text-[10.5px]">{page} / {pages}</span>
              {page < pages && (
                <Link href={buildQuery({ page: page + 1 })} className="btn btn-sm">
                  Next <ArrowRight size={11} />
                </Link>
              )}
            </div>
          </div>
        </>
      )}

      <p className="flex items-center gap-1.5 pt-1 text-[10px] text-mist-dim">
        <CalendarDays size={11} /> Dates and fees come from public organizer pages and can change — confirm before paying.
      </p>
    </div>
  );
}
