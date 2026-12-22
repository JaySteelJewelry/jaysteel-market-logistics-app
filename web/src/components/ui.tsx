import type { ReactNode } from "react";
import { Inbox } from "lucide-react";

export function Panel({
  title,
  subtitle,
  action,
  children,
  className = "",
  bodyClass = "",
  pad = true,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClass?: string;
  pad?: boolean;
}) {
  // Phones stack the action under the heading instead of squeezing the subtitle
  // into a narrow column beside it.
  return (
    <section className={`card overflow-hidden ${className}`}>
      {(title || action) && (
        <header className="flex flex-col gap-2 border-b border-line px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-3 sm:px-5">
          <div className="min-w-0">
            {title && <h2 className="text-[13px] font-semibold tracking-tight text-paper">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-[11.5px] text-mist">{subtitle}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </header>
      )}
      <div className={`${pad ? "p-4 sm:p-5" : ""} ${bodyClass}`}>{children}</div>
    </section>
  );
}

const TONES: Record<string, string> = {
  signal: "chip chip-signal",
  amber: "chip chip-amber",
  cyan: "chip chip-cyan",
  rose: "chip chip-rose",
  neutral: "chip",
};

export function Badge({
  tone = "neutral",
  children,
  className = "",
}: {
  tone?: keyof typeof TONES;
  children: ReactNode;
  className?: string;
}) {
  return <span className={`${TONES[tone] ?? TONES.neutral} ${className}`}>{children}</span>;
}

export function ScoreRing({ score }: { score: number }) {
  const value = Math.max(0, Math.min(100, score));
  return (
    <span
      className="ring-score"
      style={{ "--score": value } as React.CSSProperties}
      title={`Relevance score ${value}/100`}
      role="img"
      aria-label={`Relevance ${value} of 100`}
    >
      <span aria-hidden="true">{score}</span>
    </span>
  );
}

export function StatCard({
  label,
  value,
  sub,
  icon,
  accent = "signal",
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon?: ReactNode;
  accent?: "signal" | "cyan" | "amber" | "plain";
}) {
  const accentClass =
    accent === "cyan"
      ? "text-cyan"
      : accent === "amber"
        ? "text-amber"
        : accent === "plain"
          ? "text-paper"
          : "text-signal";
  return (
    <div className="card relative overflow-hidden p-4">
      <div className="flex items-start justify-between gap-2">
        <span className="panel-title">{label}</span>
        {icon && <span className={`${accentClass} opacity-80`}>{icon}</span>}
      </div>
      <div className={`stat-value mt-3 ${accent === "plain" ? "" : accentClass}`}>{value}</div>
      {sub && <div className="mt-2 text-[11.5px] leading-snug text-mist">{sub}</div>}
    </div>
  );
}

export function Progress({
  value,
  max = 100,
  tone = "signal",
}: {
  value: number;
  max?: number;
  tone?: "signal" | "cyan" | "amber";
}) {
  const pct = Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100));
  const bar =
    tone === "cyan" ? "bg-cyan" : tone === "amber" ? "bg-amber" : "bg-signal";
  // Every usage prints the same figure next to the bar, so the bar itself is
  // decoration and stays out of the accessibility tree.
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#18232c]" aria-hidden="true">
      <div className={`h-full rounded-full ${bar}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Sparkline({
  data,
  width = 120,
  height = 34,
  tone = "#ccf75e",
}: {
  data: number[];
  width?: number;
  height?: number;
  tone?: string;
}) {
  if (!data.length) return null;
  const max = Math.max(...data, 1);
  const step = width / Math.max(1, data.length - 1);
  const points = data.map((n, i) => `${(i * step).toFixed(1)},${(height - (n / max) * (height - 4) - 2).toFixed(1)}`);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <polyline
        points={points.join(" ")}
        fill="none"
        stroke={tone}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center">
      <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-full border border-line bg-panel-2 text-mist">
        <Inbox size={16} aria-hidden="true" />
      </div>
      <p className="text-sm font-medium text-paper">{title}</p>
      {body && <p className="max-w-sm text-xs leading-relaxed text-mist">{body}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-line bg-[#0b1116] px-1.5 py-0.5 font-mono text-[10px] text-mist">
      {children}
    </kbd>
  );
}
