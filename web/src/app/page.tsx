import Link from "next/link";
import {
  ArrowRight,
  Bot,
  Braces,
  CheckCircle2,
  Clock3,
  FileCheck2,
  Fingerprint,
  Lock,
  MapPin,
  Radar,
  ScanSearch,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
  Zap,
} from "lucide-react";
import counties from "@/data/counties.json";
import opportunities from "@/data/opportunities.json";
import { Wordmark } from "@/components/brand";
import { DemoButton } from "@/components/demo-button";
import { Badge } from "@/components/ui";
import { PLAN_LIMITS } from "@/lib/plans";

const GA = counties.filter((c) => c.state === "GA");
const FL = counties.filter((c) => c.state === "FL");
const countyNames = counties.map((c) => `${c.name} ${c.state}`);
const metroTags = [
  "Atlanta",
  "Savannah",
  "Augusta",
  "Macon",
  "Columbus",
  "Athens",
  "Jacksonville",
  "Orlando",
  "Tampa",
  "St. Pete",
  "Miami",
  "Tallahassee",
  "Gainesville",
  "Sarasota",
  "Fort Myers",
  "Pensacola",
];

const FEATURES = [
  {
    icon: Radar,
    title: "A watch grid for all 226 counties",
    body: "Scout cells rotate through every Georgia and Florida county, so a church-bazaar craft fair in Coffee County gets the same treatment as a metro art festival.",
    tag: "Coverage",
  },
  {
    icon: ShieldCheck,
    title: "Screened, not just scraped",
    body: "The screening desk re-opens the organizer's page, matches the event, and only then marks a lead verified — with fee, deadline and registration link attached.",
    tag: "Verification",
  },
  {
    icon: Send,
    title: "One tap to a filed application",
    body: "Your vendor profile becomes a complete packet. Email it from the app, or open the organizer's portal with the packet ready to paste. Every send is logged.",
    tag: "Applications",
  },
  {
    icon: Bot,
    title: "Autopilot that keeps going",
    body: "Set hourly, daily or weekly sweeps. Agents queue the least-recently-scanned counties first, enrich what they find, and roll unfinished work forward.",
    tag: "Autonomy",
  },
  {
    icon: Users,
    title: "Built for a team, not a spreadsheet",
    body: "Invite teammates, assign roles, and keep one shared pipeline. Owners and admins control keys, autopilot and billing; members work the feed.",
    tag: "Teams",
  },
  {
    icon: Braces,
    title: "An API under the hood",
    body: "Issue scoped API keys and pull the verified feed from your own tools. CSV exports for leads and applications are one click away.",
    tag: "Integrations",
  },
];

const STEPS = [
  {
    n: "01",
    title: "Scout",
    body: "Agents search county-by-county for markets, festivals, campus and city events with vendor programs.",
    icon: ScanSearch,
  },
  {
    n: "02",
    title: "Screen",
    body: "Each candidate is opened, matched and enriched. Low-confidence finds stay unverified until they clear the desk.",
    icon: FileCheck2,
  },
  {
    n: "03",
    title: "File",
    body: "Approve an opportunity and VendorScout assembles the packet, contacts the organizer and tracks the response.",
    icon: Zap,
  },
];

export default function LandingPage() {
  return (
    <div className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-[760px] bg-radial-signal" />

      <header className="sticky top-0 z-40 border-b border-line/70 bg-ink/80 backdrop-blur-xl">
        <div className="container-x flex h-16 items-center justify-between">
          <Link href="/" aria-label="VendorScout home">
            <Wordmark />
          </Link>
          <nav className="hidden items-center gap-7 text-[12.5px] text-mist md:flex">
            <a href="#product" className="hover:text-paper">Product</a>
            <a href="#coverage" className="hover:text-paper">Coverage</a>
            <a href="#how" className="hover:text-paper">How it works</a>
            <a href="#pricing" className="hover:text-paper">Pricing</a>
          </nav>
          <div className="flex items-center gap-2">
            <Link href="/login" className="btn btn-ghost btn-sm hidden sm:inline-flex">
              Sign in
            </Link>
            <Link href="/signup" className="btn btn-primary btn-sm">
              Start free <ArrowRight size={13} />
            </Link>
          </div>
        </div>
      </header>

      <main className="relative">
        {/* hero */}
        <section className="container-x grid gap-12 pb-16 pt-14 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-10 lg:pb-24 lg:pt-20">
          <div className="rise">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-signal/25 bg-signal/[0.07] px-3 py-1">
              <span className="h-1.5 w-1.5 rounded-full bg-signal pulse-dot" />
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-signal">
                Autonomous market intelligence · 226 counties
              </span>
            </div>
            <h1 className="text-balance text-[40px] font-medium leading-[1.02] tracking-[-0.035em] sm:text-[56px] lg:text-[60px]">
              Every market day in Georgia and Florida.
              <span className="display block italic text-signal">Found, screened, filed.</span>
            </h1>
            <p className="mt-5 max-w-xl text-[14.5px] leading-relaxed text-mist">
              VendorScout runs a fleet of scouting agents across all{" "}
              <span className="text-paper">159 Georgia</span> and{" "}
              <span className="text-paper">67 Florida</span> counties — city markets,
              county fairs, campus events, festivals and farmers markets with vendor
              programs. Verified leads land in your dashboard, and your applications go out
              with one tap.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link href="/signup" className="btn btn-primary px-5 py-3">
                Start free <ArrowRight size={15} />
              </Link>
              <DemoButton className="btn px-5 py-3" />
            </div>
            <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-mist-dim">
              <span className="flex items-center gap-1.5"><CheckCircle2 size={12} className="text-signal" /> No card required</span>
              <span className="flex items-center gap-1.5"><Lock size={12} className="text-signal" /> Isolated workspace</span>
              <span className="flex items-center gap-1.5"><Clock3 size={12} className="text-signal" /> Live in minutes</span>
            </p>
          </div>

          {/* live console mock */}
          <div className="rise-2 relative">
            <div className="absolute -inset-6 -z-10 rounded-[32px] bg-signal/[0.045] blur-2xl" />
            <div className="card relative overflow-hidden">
              <div className="flex items-center justify-between border-b border-line px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-signal pulse-dot" />
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-mist">
                    sweep · gwinnett county, ga
                  </span>
                </div>
                <span className="chip chip-signal">live</span>
              </div>
              <div className="relative min-h-[302px] overflow-hidden p-4">
                <div className="sweep-line pointer-events-none absolute inset-x-0 top-0 z-10 h-16 bg-gradient-to-b from-signal/[0.09] to-transparent" />
                <div className="space-y-2.5 font-mono text-[10.5px] leading-relaxed">
                  <p className="text-mist"><span className="text-signal">›</span> scout.cell_ga_metro · searching 3 source patterns</p>
                  <p className="text-mist"><span className="text-signal">›</span> fetched lawrencevillega.org/Calendar.aspx <span className="text-mist-dim">200 · 41kb</span></p>
                  <p className="text-mist"><span className="text-cyan">›</span> match: Atlanta Christkindl Market <span className="text-mist-dim">· nov 23</span></p>
                  <p className="text-mist"><span className="text-cyan">›</span> apply link + vendor fee found · relevance <span className="text-signal">91</span></p>
                  <p className="text-mist"><span className="text-amber">›</span> screening desk re-opened organizer page</p>
                  <p className="text-mist"><span className="text-signal">verified</span> · email attached · queued to feed</p>
                </div>
                <div className="mt-4 space-y-2">
                  {[
                    ["Suwanee Farmers Market", "Suwanee · Gwinnett", "Verified", 88, "$35"],
                    ["Duluth Fall Festival", "Duluth · Gwinnett", "Vendor app", 84, "$150"],
                    ["Lawrenceville Arts Market", "Lawrenceville · Gwinnett", "New", 76, "—"],
                  ].map(([title, where, state, score, fee]) => (
                    <div
                      key={String(title)}
                      className="flex items-center gap-3 rounded-lg border border-line bg-[#090e12] px-3 py-2"
                    >
                      <span className="ring-score" style={{ "--score": score } as React.CSSProperties}>
                        <span>{score}</span>
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12px] font-medium text-paper">{title}</p>
                        <p className="truncate text-[10px] text-mist">{where}</p>
                      </div>
                      <span className={`chip ${state === "Verified" ? "chip-signal" : state === "Vendor app" ? "chip-amber" : ""}`}>
                        {state}
                      </span>
                      <span className="hidden font-mono text-[10px] text-mist sm:block">{fee}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-3 divide-x divide-line border-t border-line bg-[#090d11]">
                {[
                  ["counties left", "151"],
                  ["leads this sweep", "6"],
                  ["verified", "4"],
                ].map(([label, value]) => (
                  <div key={label} className="px-3 py-2.5">
                    <p className="text-[10px] uppercase tracking-[0.13em] text-mist-dim">{label}</p>
                    <p className="mt-0.5 font-mono text-[15px] text-paper">{value}</p>
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between text-[10.5px] text-mist-dim">
              <span className="flex items-center gap-1.5"><Fingerprint size={11} /> verified against organizer source</span>
              <span>agent fleet v1.0</span>
            </div>
          </div>
        </section>

        {/* ticker */}
        <div className="relative border-y border-line bg-[#080b0e] py-3">
          <div className="flex overflow-hidden">
            <div className="marquee-track gap-2">
              {[...countyNames, ...countyNames].slice(0, 90).map((name, i) => (
                <span key={`${name}-${i}`} className="chip whitespace-nowrap font-mono text-[10px] uppercase tracking-wider text-mist-dim">
                  {name}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* stats */}
        <section className="container-x py-12">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Counties watched", "226", "159 GA · 67 FL"],
              ["Opportunities seeded", `${opportunities.length.toLocaleString()}`, "markets · festivals · campuses"],
              ["Sources monitored", "80", "city, county & campus calendars"],
              ["Agent cells", "9", "6 scout cells + 3 desks"],
            ].map(([label, value, sub]) => (
              <div key={label} className="card p-4">
                <p className="panel-title">{label}</p>
                <p className="mt-2 font-mono text-[30px] leading-none tracking-tight text-paper">{value}</p>
                <p className="mt-1.5 text-[10.5px] leading-snug text-mist">{sub}</p>
              </div>
            ))}
          </div>
        </section>

        {/* features */}
        <section id="product" className="container-x scroll-mt-24 py-14">
          <div className="mb-8 max-w-2xl">
            <p className="eyebrow">The platform</p>
            <h2 className="mt-2 text-3xl font-medium tracking-[-0.03em] sm:text-4xl">
              A market desk that never stops{" "}
              <span className="display italic text-signal">looking.</span>
            </h2>
            <p className="mt-3 text-[13.5px] leading-relaxed text-mist">
              Most vendors find out about a market after applications close. VendorScout
              flips that: continuous coverage, a verification trail, and an application
              pipeline that remembers every deadline.
            </p>
          </div>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, body, tag }) => (
              <article key={title} className="card group relative overflow-hidden p-5 transition-colors hover:border-[#2b3d4a]">
                <div className="flex items-center justify-between">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-signal/20 bg-signal/[0.07] text-signal">
                    <Icon size={16} />
                  </span>
                  <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-mist-dim">{tag}</span>
                </div>
                <h3 className="mt-4 text-[14.5px] font-semibold tracking-tight">{title}</h3>
                <p className="mt-1.5 text-[12px] leading-relaxed text-mist">{body}</p>
              </article>
            ))}
          </div>
        </section>

        {/* coverage */}
        <section id="coverage" className="container-x scroll-mt-24 py-14">
          <div className="card overflow-hidden">
            <div className="grid gap-8 p-6 md:grid-cols-[0.9fr_1.1fr] md:p-8">
              <div>
                <p className="eyebrow">County watch grid</p>
                <h2 className="mt-2 text-2xl font-medium tracking-[-0.02em] sm:text-3xl">
                  Two states. <span className="display italic text-signal">Every county.</span>
                </h2>
                <p className="mt-3 max-w-md text-[12.5px] leading-relaxed text-mist">
                  Each county carries its own coverage record: when it was last swept, how
                  many sources answered, and how many leads survived screening. Nothing is
                  hidden behind an &ldquo;all markets&rdquo; label.
                </p>
                <div className="mt-5 grid grid-cols-2 gap-3">
                  {[
                    ["Georgia", GA.length, "GA"],
                    ["Florida", FL.length, "FL"],
                  ].map(([label, count, code]) => (
                    <div key={String(code)} className="rounded-xl border border-line bg-[#0a0f14] p-4">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-mist">{code}</span>
                        <MapPin size={12} className="text-signal" />
                      </div>
                      <p className="mt-2 font-mono text-[28px] leading-none">{count}</p>
                      <p className="mt-1 text-[11px] text-mist">{label} counties watched</p>
                    </div>
                  ))}
                </div>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {metroTags.map((tag) => (
                    <span key={tag} className="chip">{tag}</span>
                  ))}
                  <span className="chip chip-signal">+210 more</span>
                </div>
              </div>
              <div className="rounded-xl border border-line bg-[#070b0e] p-4">
                <div className="mb-3 flex items-center justify-between text-[10px] text-mist">
                  <span className="font-mono uppercase tracking-[0.14em]">coverage · 226 cells</span>
                  <span className="flex items-center gap-3">
                    <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-[2px] bg-signal/80" /> leads</span>
                    <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-[2px] bg-[#22313c]" /> queued</span>
                  </span>
                </div>
                <div className="grid grid-cols-[repeat(16,minmax(0,1fr))] gap-1.5">
                  {counties.map((c, i) => {
                    const hot = i % 9 === 0 || i % 13 === 0;
                    return (
                      <span
                        key={c.fips}
                        title={`${c.name} County, ${c.state}`}
                        className={`aspect-square rounded-[3px] ${
                          hot ? "bg-signal/80" : i % 4 === 0 ? "bg-[#2a3d33]" : "bg-[#1a262f]"
                        }`}
                      />
                    );
                  })}
                </div>
                <p className="mt-3 text-[10px] leading-relaxed text-mist-dim">
                  Grid shows the seeded coverage picture. Your workspace tracks last-scanned
                  timestamps per county.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* how it works */}
        <section id="how" className="container-x scroll-mt-24 py-14">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="eyebrow">How it works</p>
              <h2 className="mt-2 text-3xl font-medium tracking-[-0.03em]">
                Three desks. <span className="display italic text-signal">One pipeline.</span>
              </h2>
            </div>
            <p className="max-w-sm text-[12px] leading-relaxed text-mist">
              Each stage has an owner and a visible trail, so you can see why a lead is in
              your feed — and exactly what it will take to apply.
            </p>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            {STEPS.map(({ n, title, body, icon: Icon }) => (
              <div key={n} className="card relative p-5">
                <span className="absolute right-5 top-4 font-mono text-[34px] leading-none text-white/[0.04]">{n}</span>
                <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-[#0c1319] text-signal">
                  <Icon size={16} />
                </span>
                <h3 className="mt-4 text-[15px] font-semibold">{title}</h3>
                <p className="mt-1.5 text-[12px] leading-relaxed text-mist">{body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* pricing */}
        <section id="pricing" className="container-x scroll-mt-24 py-14">
          <div className="mb-8 text-center">
            <p className="eyebrow">Pricing</p>
            <h2 className="mt-2 text-3xl font-medium tracking-[-0.03em]">
              Start free. Scale when the{" "}
              <span className="display italic text-signal">calendar fills.</span>
            </h2>
            <p className="mx-auto mt-3 max-w-lg text-[12.5px] text-mist">
              Every plan includes the full county watch grid. Limits apply to seats and
              sweep volume, not to what you can see.
            </p>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            {Object.entries(PLAN_LIMITS).map(([key, plan]) => (
              <div
                key={key}
                className={`card relative flex flex-col p-5 ${
                  key === "pro" ? "border-signal/35 ring-1 ring-signal/15" : ""
                }`}
              >
                {key === "pro" && (
                  <span className="absolute -top-2.5 left-5 chip chip-signal">Most popular</span>
                )}
                <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-mist">{plan.label}</p>
                <p className="mt-3 font-mono text-[34px] leading-none">
                  ${plan.price}
                  <span className="ml-1 font-sans text-[12px] text-mist">/mo</span>
                </p>
                <p className="mt-2 text-[11.5px] leading-relaxed text-mist">
                  {key === "scout"
                    ? "One operator, full coverage, daily sweeps."
                    : key === "pro"
                      ? "A working studio: more seats, more sweeps, priority verification."
                      : "Multi-market teams with API volume and advanced controls."}
                </p>
                <ul className="mt-4 space-y-1.5 text-[11.5px] text-mist">
                  <li className="flex items-center gap-2"><CheckCircle2 size={12} className="text-signal" /> {plan.seats} seat{plan.seats > 1 ? "s" : ""}</li>
                  <li className="flex items-center gap-2"><CheckCircle2 size={12} className="text-signal" /> {plan.scansPerMonth.toLocaleString()} sweeps / month</li>
                  <li className="flex items-center gap-2"><CheckCircle2 size={12} className="text-signal" /> {plan.pagesPerScan} source pages per sweep</li>
                  <li className="flex items-center gap-2"><CheckCircle2 size={12} className="text-signal" /> One-tap application packets</li>
                </ul>
                <Link
                  href="/signup"
                  className={`btn mt-5 w-full ${key === "pro" ? "btn-primary" : ""}`}
                >
                  {key === "scout" ? "Start free" : `Choose ${plan.label}`}
                </Link>
              </div>
            ))}
          </div>
        </section>

        {/* security */}
        <section className="container-x py-10">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-[#090d11] px-5 py-4">
            <div className="flex items-center gap-2 text-[12px] font-medium">
              <ShieldCheck size={15} className="text-signal" /> Security by default
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-[10.5px] text-mist">
              <span>PBKDF2-hashed passwords</span>
              <span>HTTP-only session tokens</span>
              <span>Per-workspace data isolation</span>
              <span>Audit trail</span>
              <span>Rate-limited auth</span>
              <span>Hashed API keys</span>
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="container-x py-16">
          <div className="relative overflow-hidden rounded-2xl border border-signal/20 bg-gradient-to-br from-[#121a12] via-[#0b1110] to-[#0a0f13] px-6 py-12 text-center sm:px-12">
            <div className="pointer-events-none absolute inset-0 bg-grid opacity-[0.35]" />
            <div className="relative">
              <Badge tone="signal"><Sparkles size={11} /> Built for the 2027 market season</Badge>
              <h2 className="mx-auto mt-4 max-w-2xl text-balance text-3xl font-medium tracking-[-0.03em] sm:text-4xl">
                Stop hunting for vendor applications.{" "}
                <span className="display italic text-signal">Start filing them.</span>
              </h2>
              <p className="mx-auto mt-3 max-w-lg text-[12.5px] leading-relaxed text-mist">
                Open a workspace, complete your vendor profile, and let the fleet show you
                what every county has open right now.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <Link href="/signup" className="btn btn-primary px-5 py-3">
                  Create your workspace <ArrowRight size={15} />
                </Link>
                <Link href="/login" className="btn px-5 py-3">Sign in</Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-[#070a0d]">
        <div className="container-x flex flex-col gap-6 py-10 md:flex-row md:items-start md:justify-between">
          <div className="max-w-xs">
            <Wordmark />
            <p className="mt-3 text-[11.5px] leading-relaxed text-mist">
              Autonomous vendor-market intelligence for Georgia and Florida. Built for
              makers, growers and market regulars.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-8 text-[11.5px] sm:grid-cols-3">
            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-mist-dim">Product</p>
              <ul className="space-y-1.5 text-mist">
                <li><a href="#product" className="hover:text-paper">Features</a></li>
                <li><a href="#coverage" className="hover:text-paper">Coverage</a></li>
                <li><a href="#pricing" className="hover:text-paper">Pricing</a></li>
                <li><Link href="/signup" className="hover:text-paper">Get started</Link></li>
              </ul>
            </div>
            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-mist-dim">Platform</p>
              <ul className="space-y-1.5 text-mist">
                <li><Link href="/login" className="hover:text-paper">Console</Link></li>
                <li><Link href="/app/settings?tab=api" className="hover:text-paper">API keys</Link></li>
                <li><span className="text-mist-dim">Status: operational</span></li>
              </ul>
            </div>
            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-mist-dim">Legal</p>
              <ul className="space-y-1.5 text-mist">
                <li><span className="text-mist-dim">Terms</span></li>
                <li><span className="text-mist-dim">Privacy</span></li>
                <li><span className="text-mist-dim">Responsible automation</span></li>
              </ul>
            </div>
          </div>
        </div>
        <div className="container-x flex flex-wrap items-center justify-between gap-2 border-t border-line py-4 text-[10px] text-mist-dim">
          <span>© {new Date().getFullYear()} VendorScout. Data is gathered from public organizer pages; always confirm details with the organizer.</span>
          <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-signal" /> fleet operational</span>
        </div>
      </footer>
    </div>
  );
}
