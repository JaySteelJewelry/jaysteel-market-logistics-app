export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
  });
}

export function formatDateLong(value: string | null | undefined): string {
  if (!value) return "Date TBD";
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", {
    weekday: "short",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

export function relativeTime(value: string | null | undefined): string {
  if (!value) return "never";
  const then = new Date(value).getTime();
  if (Number.isNaN(then)) return "never";
  const diff = Date.now() - then;
  const mins = Math.round(diff / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(value);
}

export function daysUntil(value: string | null | undefined): number | null {
  if (!value) return null;
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  return Math.ceil((date.getTime() - Date.now()) / 86_400_000);
}

/**
 * Fees arrive with the scanner's note attached ("$25.00 (from organizer page; check
 * tier)", sometimes cut off mid-note) or as prose ("Free", "Not published"); print
 * what a vendor can act on.
 */
function feeNote(value: string | null | undefined): string {
  const cleaned = String(value ?? "")
    .replace(/\s*\([^)]*\)?\s*$/, "")
    .trim();
  return /^(not published|unknown|tbd|n\/a)$/i.test(cleaned) ? "" : cleaned;
}

export function money(value: string | null | undefined): string {
  const cleaned = feeNote(value);
  if (!cleaned) return "Fee TBD";
  return /^\d/.test(cleaned) && !/[$%]/.test(cleaned) ? `$${cleaned}` : cleaned;
}

/**
 * Notes that name no figure of their own, mapped to a label that does not
 * overstate them. Anything else keeps its full note (and truncates).
 */
const FEE_LABELS: Array<[RegExp, string]> = [
  [/^n\/a\b/i, "N/A"],
  [/\bnot published\b/i, "Unknown"],
  [/^free\b|^no (?:[a-z]+ )?fee[.!]?$/i, "Free"],
  [
    /\b(apply|application|contact|inquir)\w*\b[^.]{0,30}\b(pricing|price|rate|fee|coordinator|organizer|city)\b/i,
    "On request",
  ],
  [/\bper (day|night)\b/i, "Per day"],
  [/\bvaries\b|\bnon-?profit/i, "Varies"],
];

/**
 * A fee note read at a glance: the dollar figure (or share) it states, since
 * "$10 per 10x10 space, paid on market day" cannot fit a narrow column. A note
 * that names no figure gets a short label only when the label is honest about
 * it. The note itself stays in the tooltip.
 */
export function feeAmount(value: string | null | undefined): string {
  const note = feeNote(value);
  const compact = note.replace(/\s+/g, "");
  const amount =
    compact.match(/\$\d[\d,]*(?:\.\d{1,2})?(?:[-–]\$?\d[\d,]*(?:\.\d{1,2})?)?/) ??
    compact.match(/\d{1,3}(?:\.\d+)?%/);
  if (amount) return amount[0];
  return FEE_LABELS.find(([pattern]) => pattern.test(note))?.[1] ?? money(value);
}

/**
 * Fee for places with no column header of their own: "Fee $40", "Fee TBD", or the
 * short label on its own ("Free", "On request") where prefixing would read wrong.
 */
export function feeLabel(value: string | null | undefined): string {
  const amount = feeAmount(value);
  return /^[$%\d]/.test(amount) ? `Fee ${amount}` : amount;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export function slugLabel(value: string): string {
  return value.replace(/_/g, " ");
}

export function scoreTone(score: number): string {
  if (score >= 80) return "text-signal";
  if (score >= 60) return "text-amber";
  return "text-mist";
}

export function statusLabel(status: string): string {
  const labels: Record<string, string> = {
    new: "New",
    reviewing: "Reviewing",
    applied: "Applied",
    accepted: "Accepted",
    declined: "Declined",
    skipped: "Skipped",
    ready: "Packet ready",
    submitted: "Submitted",
    paid: "Paid",
    withdrawn: "Withdrawn",
    completed: "Completed",
    running: "Running",
    failed: "Failed",
    retrial: "On trial",
    reset: "Reset",
    idle: "Idle",
    paused: "Paused",
    error: "Error",
  };
  return labels[status] ?? status;
}
