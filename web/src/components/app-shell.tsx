"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Bot,
  ChevronDown,
  Gauge,
  LayoutDashboard,
  LogOut,
  Map,
  Menu,
  Radar,
  Send,
  Settings2,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
import { Wordmark } from "@/components/brand";
import { initials } from "@/lib/format";

const NAV = [
  { href: "/app", label: "Command center", icon: LayoutDashboard },
  { href: "/app/opportunities", label: "Opportunities", icon: Radar },
  { href: "/app/counties", label: "County grid", icon: Map },
  { href: "/app/agents", label: "Agent fleet", icon: Bot },
  { href: "/app/yield", label: "Discovery yield", icon: Gauge },
  { href: "/app/applications", label: "Applications", icon: Send },
  { href: "/app/settings", label: "Settings", icon: Settings2 },
];

const PLAN_LABEL: Record<string, string> = {
  scout: "Scout",
  pro: "Pro",
  agency: "Agency",
};

export function AppShell({
  children,
  user,
  workspace,
  role,
  plan,
  scansUsed,
  scansLimit,
  seatsUsed,
  seatsLimit,
}: {
  children: React.ReactNode;
  user: { name: string; email: string };
  workspace: { name: string; slug: string };
  role: string;
  plan: string;
  scansUsed: number;
  scansLimit: number;
  seatsUsed: number;
  seatsLimit: number;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const drawer = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);

  const isActive = (href: string) =>
    href === "/app" ? pathname === "/app" : pathname.startsWith(href);

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/");
    router.refresh();
  };

  // The sheet covers the page, so it behaves like a dialog: Escape dismisses it,
  // the page behind it stops scrolling, and focus lands inside it and comes back.
  useEffect(() => {
    if (!open) return;
    const trigger = menuButton.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    drawer.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      trigger?.focus();
    };
  }, [open]);

  const nav = (
    <nav className="flex flex-1 flex-col gap-0.5 px-2.5 py-4">
      <p className="px-2.5 pb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-mist-dim">
        Workspace
      </p>
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = isActive(href);
        return (
          <Link
            key={href}
            href={href}
            onClick={() => setOpen(false)}
            aria-current={active ? "page" : undefined}
            className={`group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition-colors ${
              active
                ? "bg-signal/10 font-semibold text-paper ring-1 ring-signal/20"
                : "text-mist hover:bg-white/5 hover:text-paper"
            }`}
          >
            <Icon
              size={15}
              className={active ? "text-signal" : "text-mist-dim group-hover:text-paper"}
            />
            {label}
            {active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-signal" />}
          </Link>
        );
      })}

      <div className="mt-5 rounded-xl border border-line bg-gradient-to-b from-[#111b16] to-[#0a0f13] p-3">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-signal">
          <Sparkles size={12} /> Autopilot
        </div>
        <p className="mt-1.5 text-[11px] leading-relaxed text-mist">
          Scout cells sweep counties on your cadence and enrich new leads before they hit the feed.
        </p>
        <div className="mt-2.5 flex items-center justify-between text-[10px] text-mist-dim">
          <span>{PLAN_LABEL[plan] ?? plan} plan</span>
          <span>
            {scansUsed}/{scansLimit} sweeps
          </span>
        </div>
        <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[#1a252e]">
          <div
            className="h-full rounded-full bg-signal"
            style={{ width: `${Math.min(100, (scansUsed / Math.max(1, scansLimit)) * 100)}%` }}
          />
        </div>
        <Link
          href="/app/settings?tab=billing"
          className="mt-2.5 inline-flex items-center gap-1 text-[10.5px] font-semibold text-signal hover:underline"
        >
          <Zap size={10} /> Manage plan
        </Link>
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen bg-ink">
      {/* desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r border-line bg-[#080b0f]/95 lg:flex">
        <div className="flex h-16 items-center border-b border-line px-4">
          <Link href="/app">
            <Wordmark />
          </Link>
        </div>
        <div className="border-b border-line px-3 py-3">
          <Link
            href="/app/settings?tab=workspace"
            className="flex w-full items-center gap-2.5 rounded-lg border border-line bg-[#0c1218] px-2.5 py-2 text-left hover:border-[#2b3b48]"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-signal/15 text-[11px] font-bold text-signal">
              {initials(workspace.name)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12px] font-semibold">{workspace.name}</span>
              <span className="block truncate text-[10px] text-mist">{role} · {workspace.slug}</span>
            </span>
            <ChevronDown size={13} className="text-mist" />
          </Link>
        </div>
        {nav}
        <div className="border-t border-line p-3">
          <div className="flex items-center gap-2 px-1 py-1">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1a2732] text-[11px] font-bold text-paper">
              {initials(user.name)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12px] font-medium">{user.name}</p>
              <p className="truncate text-[10px] text-mist">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={logout}
              title="Sign out"
              aria-label="Sign out"
              className="rounded-md p-1.5 text-mist hover:bg-white/5 hover:text-rose"
            >
              <LogOut size={14} />
            </button>
          </div>
          <p className="mt-2 px-1 text-[10px] text-mist-dim">
            {seatsUsed}/{seatsLimit} seats · {role}
          </p>
        </div>
      </aside>

      {/* mobile top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-[#080b0f]/95 px-4 backdrop-blur lg:hidden">
        <Link href="/app">
          <Wordmark compact />
        </Link>
        <button
          ref={menuButton}
          type="button"
          onClick={() => setOpen(true)}
          className="rounded-lg border border-line p-2 text-mist"
          aria-label="Open navigation"
          aria-expanded={open}
          aria-controls="mobile-navigation"
        >
          <Menu size={17} />
        </button>
      </header>

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          />
          <div
            ref={drawer}
            id="mobile-navigation"
            role="dialog"
            aria-modal="true"
            aria-label="Workspace navigation"
            tabIndex={-1}
            className="absolute inset-y-0 left-0 flex w-[280px] flex-col border-r border-line bg-[#080b0f] focus:outline-none"
          >
            <div className="flex h-14 items-center justify-between border-b border-line px-4">
              <Wordmark compact />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-md p-1.5 text-mist"
                aria-label="Close"
              >
                <X size={17} />
              </button>
            </div>
            <div className="border-b border-line px-3 py-3">
              <div className="flex items-center gap-2.5 rounded-lg border border-line bg-[#0c1218] px-2.5 py-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-signal/15 text-[11px] font-bold text-signal">
                  {initials(workspace.name)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[12px] font-semibold">{workspace.name}</p>
                  <p className="truncate text-[10px] text-mist">{PLAN_LABEL[plan] ?? plan} plan</p>
                </div>
              </div>
            </div>
            {nav}
            <div className="border-t border-line p-3">
              <button
                type="button"
                onClick={logout}
                className="btn btn-sm w-full justify-start gap-2 text-mist"
              >
                <LogOut size={13} /> Sign out
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="lg:pl-[248px]">
        <div className="mx-auto w-full max-w-[1240px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </div>
        <footer className="mx-auto flex w-full max-w-[1240px] flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-5 text-[10.5px] text-mist-dim sm:px-6 lg:px-8">
          <span>VendorScout · autonomous market intelligence for GA + FL</span>
          <span className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-signal pulse-dot" />
            fleet online
          </span>
        </footer>
      </main>
    </div>
  );
}
