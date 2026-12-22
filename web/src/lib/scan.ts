import "server-only";
import { BlockList, isIP } from "node:net";
import { all, count, first, now, run } from "./db";
import { dedupeKey } from "./dedupe";
import {
  FAILURE_TTL_HOURS,
  HOUR_MS,
  PAGE_CACHE_TTL_HOURS,
  RETRY_AFTER_CAP_HOURS,
  type PageFailure,
} from "./page-windows";
import { randomId } from "./auth";
import { DEFAULT_SETTINGS } from "./defaults";
import {
  SOURCE_COLUMNS,
  SOURCE_FROM,
  recordSourceSweep,
  setSourceState,
  sourceState,
} from "./sources";
import type { WorkspaceSettings } from "./types";

interface SearchHit {
  title: string;
  url: string;
  snippet: string;
}

interface Extracted {
  title: string;
  date: string;
  endDate: string;
  applyUrl: string;
  email: string;
  fee: string;
  deadline: string;
  location: string;
  text: string;
}

interface Candidate {
  title: string;
  date: string;
  endDate: string;
  url: string;
  applyUrl: string;
  email: string;
  fee: string;
  deadline: string;
  location: string;
  city: string;
  county: string;
  state: string;
  notes: string;
  sourceLabel: string;
  score: number;
}

export interface ScanLogEntry {
  t: string;
  level: "info" | "success" | "warn" | "error";
  agent: string;
  message: string;
}

export interface ScanResult {
  runId: string;
  status: "completed" | "failed";
  stats: {
    countiesScanned: number;
    sourcesChecked: number;
    /** Pages read over the network; pages served from the shared cache are in `cacheHits`. */
    pagesFetched: number;
    cacheHits: number;
    /** Dead URLs whose recorded failure was reused, by kind, so no fetch was made. */
    deadSkips: Record<PageFailure, number>;
    discovered: number;
    verified: number;
    updated: number;
    skipped: number;
    errors: number;
    /** Leads and units kept per channel, so each channel is scored on its own. */
    feedLeads: number;
    searchLeads: number;
    vendorSources: number;
    vendorLeads: number;
    vendorLinksSeen: number;
    sitemapSources: number;
    sitemapPages: number;
    sitemapLeads: number;
    sitemapDocs: number;
    /** Sources parked this sweep, across every channel. */
    parkedSources: number;
    retrials: number;
    /** Why candidates were screened out, counted by reason. */
    rejections: Record<string, number>;
    durationMs: number;
  };
  log: ScanLogEntry[];
}

const UA =
  "Mozilla/5.0 (compatible; VendorScoutBot/1.0; +https://vendorscout.app/bot)";
const PRIVATE_HOST =
  /^(localhost|127\.|0\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/i;
/** IPv4 loopback, private, link-local and carrier-grade NAT ranges. */
const PRIVATE_IPV4 = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
] as const) {
  PRIVATE_IPV4.addSubnet(net, prefix, "ipv4");
}
/**
 * IPv6 loopback, unspecified, unique-local, link-local and multicast ranges,
 * plus forms that embed an IPv4 address (mapped, NAT64, 6to4, Teredo) so they
 * cannot smuggle in a private IPv4. Kept apart from the IPv4 list because a
 * BlockList matches every IPv4 address against `::ffff:0:0/96`.
 */
const PRIVATE_IPV6 = new BlockList();
for (const [net, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
  ["::ffff:0:0", 96],
  ["64:ff9b::", 96],
  ["64:ff9b:1::", 48],
  ["2002::", 16],
  ["2001::", 32],
] as const) {
  PRIVATE_IPV6.addSubnet(net, prefix, "ipv6");
}

/** True for loopback, private, link-local or reserved hosts, IPv4 or IPv6. */
function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (PRIVATE_HOST.test(host)) return true;
  const ip = host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
  const family = isIP(ip);
  if (family === 4) return PRIVATE_IPV4.check(ip, "ipv4");
  if (family === 6) return PRIVATE_IPV6.check(ip, "ipv6");
  return false;
}
const STRONG_SIGNAL =
  /\b(vendors?|exhibitors?|artisans?|craft (fair|show|market)|farmers'? market|flea market|pop-?up market|makers market|vendor market|handmade|swap meet)\b/i;
const WEAK_SIGNAL = /\b(markets?|festivals?|fairs?|bazaars?|crafts?|expos?)\b/i;
const VENDOR_INTENT =
  /\b(vendor|exhibitor|seller|booth (application|registration|space|fee)|apply as a vendor|vendor application)\b/i;
/** Procurement, permitting and directory pages are not markets. */
const NOT_A_MARKET =
  /\b(debarred|procurement|request for proposal|rfp|bid(ding)?|vendor directory|business license|food truck permit|employment|job opening|careers?)\b/i;
/** Sitemap index children that never hold event pages. */
const SITEMAP_CHILD_SKIP =
  /\/(tag|category|author|attachment|taxonomy|comments?)(\/|\.|$)|sitemap[_\-.]?(image|video|news)|-media\.xml|sitemap\.xml\.gz$/i;
/** Event-bearing child sitemaps sort ahead of the generic page/post ones. */
const SITEMAP_CHILD_HINT = /(event|market|vendor|festival|fair|calendar|community|recreation|arts?|page|post)/i;
/** Wall-clock budget for one sweep, with the tail reserved for verification. */
const RUN_BUDGET_MS = 45_000;
const VERIFY_RESERVE_MS = 12_000;
/** A sitemap source has this many sweeps to produce a lead before it is parked. */
const SITEMAP_PROBATION_SWEEPS = 3;
/** Registry feeds and vendor portals get a longer window before parking. */
const FEED_PROBATION_SWEEPS = 6;
/** How long a parked source waits before it gets one more trial. */
const RETRIAL_DAYS = 14;
/** A vendor-portal link is not re-fetched until this long after it was last seen. */
export const SEEN_LINK_TTL_DAYS = 30;
/** Sitemaps and event pages are small; anything larger is not worth storing. */
const MAX_CACHED_PAGE = 512_000;

/** Campus calendars are noisy: require a real vendor signal, not just "affairs". */
function isVendorEvent(text: string): boolean {
  if (NOT_A_MARKET.test(text) || !VENDOR_INTENT.test(text)) return false;
  return STRONG_SIGNAL.test(text) || WEAK_SIGNAL.test(text);
}

function safeUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (!/^https?:$/.test(url.protocol)) return null;
    if (isPrivateHost(url.hostname)) return null;
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

/** Page reads go through the shared cache: a hit costs one row read, a miss one fetch. */
type PageLoader = (url: string, timeoutMs?: number) => Promise<string | null>;

/** Run async work over a list with a fixed number of workers. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

function resolveUrl(raw: string, base: string): string {
  try {
    return new URL(decodeEntities(raw).trim(), base).toString();
  } catch {
    return "";
  }
}

/** Markers only a bot wall uses; a real page does not carry them. */
const CHALLENGE_MARKER =
  /<title>\s*(?:just a moment|attention required|access denied|verifying you are human)|cf-browser-verification|__cf_chl|cf_chl_opt|_incapsula_resource|px-captcha|captcha-delivery\.com|checking your browser before accessing|please (?:enable|turn on) javascript and cookies to continue/i;

/**
 * Bot walls answer 200 with a short interstitial. Caching that as a good page
 * would hide the URL from every tenant for the success TTL and feed "Just a
 * moment…" into the lead gates, so it is treated as a blocked read instead.
 */
function looksLikeChallenge(html: string): boolean {
  return CHALLENGE_MARKER.test(html.slice(0, 6000));
}

/** A 404/410 will not come back on its own; a refusal will not lift within a sweep. */
function failureForStatus(status: number): PageFailure {
  if (status === 404 || status === 410) return "missing";
  if (status === 401 || status === 403 || status === 451) return "blocked";
  return "transient"; // 429, 5xx, and anything unexpected
}

/**
 * `Retry-After` is delta-seconds or an HTTP date. A host that names a deadline
 * is honoured by not fetching that URL again before it, up to the cap.
 */
function retryAfterSeconds(res: Response): number {
  const raw = res.headers.get("retry-after")?.trim() ?? "";
  if (!raw) return 0;
  const seconds = /^\d+$/.test(raw) ? Number(raw) : (Date.parse(raw) - Date.now()) / 1000;
  if (!Number.isFinite(seconds)) return 0;
  return Math.max(0, Math.min(seconds, RETRY_AFTER_CAP_HOURS * 3600));
}

/**
 * A read is either usable text or a failure with the reason it is remembered
 * under. `wall` means the host itself turned us away — a challenge interstitial
 * or a rate limit with a deadline — rather than one page being absent or ungated
 * for this URL.
 */
type PageRead =
  | { ok: true; text: string }
  | { ok: false; failure: PageFailure; retryAfter?: number; wall?: boolean };

/** 429 or 5xx: the host is refusing work, not this one page. */
function isRateStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

/** Redirects are followed by hand so every hop is re-checked by `safeUrl`. */
const MAX_REDIRECTS = 5;

/** Callers pass a URL already normalised by `safeUrl`. */
async function fetchText(url: string, timeoutMs = 8000): Promise<PageRead> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let current = url;
    let res: Response | null = null;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const attempt = await fetch(current, {
        signal: controller.signal,
        redirect: "manual",
        headers: {
          "user-agent": UA,
          accept: "text/html,application/rss+xml,application/xml,application/json;q=0.9,*/*;q=0.5",
        },
      });
      const location = attempt.headers.get("location");
      if (attempt.status < 300 || attempt.status >= 400 || !location) {
        res = attempt;
        break;
      }
      try {
        await attempt.body?.cancel();
      } catch {
        /* ignore */
      }
      if (hop === MAX_REDIRECTS) break;
      // A redirect target is a new URL, so it gets the same checks as the first.
      let next: string | null = null;
      try {
        next = safeUrl(new URL(location, current).toString());
      } catch {
        next = null;
      }
      if (!next) return { ok: false, failure: "blocked" };
      current = next;
    }
    if (!res) return { ok: false, failure: "transient" };
    // Cloudflare marks its own interstitials, including the ones served with 200.
    if (res.headers.get("cf-mitigated") === "challenge") {
      return { ok: false, failure: "blocked", wall: true };
    }
    if (!res.ok) {
      const retryAfter = retryAfterSeconds(res);
      return {
        ok: false,
        failure: failureForStatus(res.status),
        retryAfter,
        // A rate limit that names a deadline is a verdict on the host. A plain
        // 401/403/451 is often one gated page, so it stays per-URL.
        wall: isRateStatus(res.status) && retryAfter > 0,
      };
    }
    const type = res.headers.get("content-type") ?? "";
    if (!/text\/|application\/(rss|xml|json|ld\+json)/i.test(type)) {
      return { ok: false, failure: "missing" };
    }
    const text = (await res.text()).slice(0, 1_200_000);
    if (looksLikeChallenge(text)) return { ok: false, failure: "blocked", wall: true };
    return { ok: true, text };
  } catch {
    return { ok: false, failure: "transient" };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Only a real wall is carried up to the host: a challenge interstitial or a
 * rate limit with a deadline means every other link there would spend a fetch
 * to learn the same thing. A 404, a timeout, or a single 401/403/451 on one
 * gated page says nothing about its neighbours and stays per-URL.
 */
async function rememberHostBackoff(
  url: string,
  read: { failure: PageFailure; retryAfter?: number; wall?: boolean },
): Promise<void> {
  if (!read.wall) return;
  const waitMs = Math.max(FAILURE_TTL_HOURS[read.failure] * HOUR_MS, (read.retryAfter ?? 0) * 1000);
  await run(
    `INSERT INTO host_backoff (host, until, failure, retry_after) VALUES (?, ?, ?, ?)
       ON CONFLICT(host) DO UPDATE SET
         failure = CASE WHEN excluded.until > host_backoff.until
                        THEN excluded.failure ELSE host_backoff.failure END,
         until = MAX(host_backoff.until, excluded.until),
         retry_after = MAX(host_backoff.retry_after, excluded.retry_after)`,
    [new URL(url).hostname, Date.now() + waitMs, read.failure, read.retryAfter ?? 0],
  );
}

function decodeEntities(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)));
}

function stripTags(html: string): string {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
}

/* ------------------------------------------------------------------ search */

/** Optional county search. Without a key we rely on the source registry. */
function hasSearchProvider(): boolean {
  return Boolean(process.env.SERPER_API_KEY);
}

async function searchWeb(query: string): Promise<SearchHit[]> {
  const key = process.env.SERPER_API_KEY;
  if (!key) return [];
  try {
    const res = await fetch("https://google.serper.dev/search", {
      method: "POST",
      headers: { "x-api-key": key, "content-type": "application/json" },
      body: JSON.stringify({ q: query, num: 8, gl: "us" }),
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      organic?: { title: string; link: string; snippet?: string }[];
    };
    return (data.organic ?? []).map((r) => ({
      title: stripTags(r.title),
      url: r.link,
      snippet: stripTags(r.snippet ?? ""),
    }));
  } catch {
    return [];
  }
}

/* ------------------------------------------------------------------ feeds */

const MONTHS =
  "January|February|March|April|May|June|July|August|September|October|November|December";

function findDate(text: string): string {
  const iso = text.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (iso) return iso[0];
  const long = text.match(
    new RegExp(`\b(${MONTHS})\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(20\\d{2})\b`, "i"),
  );
  if (long) {
    const d = new Date(`${long[1]} ${long[2]}, ${long[3]}`);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  const numeric = text.match(/\b(\d{1,2})\/(\d{1,2})\/(20\d{2})\b/);
  if (numeric) {
    const d = new Date(`${numeric[3]}-${numeric[1].padStart(2, "0")}-${numeric[2].padStart(2, "0")}`);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  return "";
}

function xmlTag(block: string, tag: string): string {
  const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
  return match ? stripTags(match[1]) : "";
}

/** Parse RSS 2.0 or Atom items into raw event candidates. */
function parseFeed(xml: string, baseUrl: string, sourceLabel: string): Candidate[] {
  const out: Candidate[] = [];
  const blocks = [
    ...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi),
    ...xml.matchAll(/<entry[\s>][\s\S]*?<\/entry>/gi),
  ].map((m) => m[0]);
  if (!blocks.length) return out;

  for (const block of blocks.slice(0, 120)) {
    const title = xmlTag(block, "title");
    if (!title) continue;
    const rawLink =
      block.match(/<link[^>]*href=["']([^"']+)["']/i)?.[1] ??
      block.match(/<link>([\s\S]*?)<\/link>/i)?.[1] ??
      xmlTag(block, "guid");
    let url = "";
    try {
      url = new URL(decodeEntities(String(rawLink ?? "").trim()), baseUrl).toString();
    } catch {
      url = "";
    }
    if (!safeUrl(url)) continue;
    const description = xmlTag(block, "description") || xmlTag(block, "summary") || xmlTag(block, "content");
    const dateText = `${xmlTag(block, "startDate")} ${xmlTag(block, "pubDate")} ${xmlTag(block, "updated")} ${xmlTag(block, "dc:date")}`;
    const blob = `${title} ${description}`;
    if (!isVendorEvent(blob)) continue;
    out.push(
      makeCandidate({
        title: title.slice(0, 140),
        date: findDate(dateText) || findDate(blob),
        url,
        email: emailIn(description),
        fee: feeIn(description),
        notes: description.slice(0, 400),
        sourceLabel,
      }),
    );
  }
  return out;
}

/* ------------------------------------------------------------------ JSON-LD */

function walkJsonLd(html: string): Partial<Extracted>[] {
  const events: Partial<Extracted>[] = [];
  const blocks = [
    ...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi),
  ];
  const queue: unknown[] = [];
  for (const block of blocks) {
    try {
      queue.push(JSON.parse(decodeEntities(block[1]).trim()));
    } catch {
      /* malformed JSON-LD is common */
    }
  }
  let guard = 0;
  while (queue.length && guard < 800 && events.length < 40) {
    guard++;
    const node = queue.shift() as Record<string, unknown>;
    if (!node || typeof node !== "object") continue;
    const type = node["@type"];
    const types = Array.isArray(type) ? type.map(String) : [String(type ?? "")];
    if (types.some((t) => t.toLowerCase().includes("event"))) {
      const location = node.location as Record<string, unknown> | undefined;
      const address =
        (location?.address as Record<string, unknown> | string | undefined) ?? "";
      const offers = node.offers as Record<string, unknown> | undefined;
      events.push({
        title: stripTags(String(node.name ?? "")),
        date: String(node.startDate ?? "").slice(0, 10),
        endDate: String(node.endDate ?? "").slice(0, 10),
        applyUrl: String(node.url ?? ""),
        fee: offers && (typeof offers.price === "number" || typeof offers.price === "string") ? `$${offers.price}` : "",
        location:
          typeof address === "string"
            ? address
            : [address.streetAddress, address.addressLocality, address.addressRegion]
                .filter(Boolean)
                .join(", "),
        text: stripTags(String(node.description ?? "")),
      });
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) queue.push(...value);
      else if (value && typeof value === "object") queue.push(value);
    }
  }
  return events;
}

function extractPage(html: string, baseUrl: string): Extracted {
  const text = stripTags(html);
  const jsonLd = walkJsonLd(html)[0] ?? null;
  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);

  const anchorRe = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let applyUrl = "";
  let m: RegExpExecArray | null;
  while ((m = anchorRe.exec(html))) {
    const label = stripTags(m[2]).toLowerCase();
    if (
      /^(apply|vendor application|vendor registration|register as a vendor|exhibitor application|booth application|apply now|vendor info)/.test(label) ||
      (/vendor|exhibitor/.test(label) && /apply|register|application|form/.test(label))
    ) {
      try {
        const candidate = new URL(decodeEntities(m[1]), baseUrl).toString();
        if (safeUrl(candidate)) {
          applyUrl = candidate;
          break;
        }
      } catch {
        /* ignore */
      }
    }
  }

  const emailMatch = text.match(/[\w.+-]+@[\w-]+\.[\w.-]{2,}/);
  const feeMatch = text.match(/\$\s?\d{2,5}(?:\.\d{2})?/);
  const deadlineMatch = text.match(
    /(?:application deadline|apply by|applications? due|deadline)[:\s]{0,4}((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2}(?:,?\s+20\d{2})?|20\d{2}-\d{2}-\d{2})/i,
  );
  const parsedDeadline = deadlineMatch
    ? findDate(`${deadlineMatch[1]}, ${new Date().getFullYear()}`) || findDate(deadlineMatch[1])
    : "";

  return {
    title:
      jsonLd?.title ||
      (h1 ? stripTags(h1[1]) : "") ||
      (titleTag ? stripTags(titleTag[1]) : ""),
    date: jsonLd?.date || findDate(text),
    endDate: jsonLd?.endDate ?? "",
    applyUrl: jsonLd?.applyUrl && safeUrl(jsonLd.applyUrl) ? jsonLd.applyUrl : applyUrl,
    email: emailMatch?.[0] ?? "",
    fee: jsonLd?.fee || feeMatch?.[0] || "",
    deadline: parsedDeadline,
    location: jsonLd?.location ?? "",
    text: text.slice(0, 8000),
  };
}

/* -------------------------------------------------------------- candidates */

function makeCandidate(input: Partial<Candidate> & { title: string; url: string }): Candidate {
  return {
    date: "",
    endDate: "",
    applyUrl: "",
    email: "",
    fee: "",
    deadline: "",
    location: "",
    city: "",
    county: "",
    state: "",
    notes: "",
    sourceLabel: "",
    score: 0,
    ...input,
  };
}

function emailIn(text: string): string {
  return text.match(/[\w.+-]+@[\w-]+\.[\w.-]{2,}/)?.[0] ?? "";
}

function feeIn(text: string): string {
  return text.match(/\$\s?\d{2,5}(?:\.\d{2})?/)?.[0] ?? "";
}

/** Localist exposes the same event shape through its HTML payload and /api/2/events. */
function localistCandidates(data: unknown, sourceLabel: string): Candidate[] {
  const events = (data as { events?: { event?: Record<string, unknown> }[] } | null)?.events ?? [];
  return events.map((entry) => {
    const ev = entry.event ?? {};
    const description = String(ev.description_text ?? ev.description ?? "");
    const location = String(ev.location_name ?? ev.geo_address ?? "");
    return makeCandidate({
      title: String(ev.title ?? "").slice(0, 140),
      date: String(ev.first_date ?? ev.start ?? "").slice(0, 10),
      endDate: String(ev.last_date ?? ev.end ?? "").slice(0, 10),
      url: String(ev.localist_url ?? ev.url ?? ""),
      email: emailIn(`${description} ${location}`),
      fee: feeIn(`${description} ${location}`),
      location,
      notes: description.slice(0, 400),
      sourceLabel,
    });
  });
}

function jsonLdCandidates(html: string, sourceUrl: string, sourceLabel: string): Candidate[] {
  return walkJsonLd(html).map((ev) =>
    makeCandidate({
      title: String(ev.title ?? "").slice(0, 140),
      date: ev.date ?? "",
      endDate: ev.endDate ?? "",
      url: ev.applyUrl || sourceUrl,
      fee: ev.fee ?? "",
      location: ev.location ?? "",
      notes: (ev.text ?? "").slice(0, 400),
      sourceLabel,
    }),
  );
}

/** Vendor-specific pages sort ahead of generic city event pages. */
function locationRank(loc: string): number {
  let score = 0;
  if (/vendor|application|registration/i.test(loc)) score += 3;
  if (/craft|farmers?-market|art.*festival|maker/i.test(loc)) score += 2;
  if (/market|festival/i.test(loc)) score += 1;
  return score;
}

function scoreCandidate(input: {
  title: string;
  text: string;
  date: string;
  applyUrl: string;
  fee: string;
  email: string;
  county: string;
}): number {
  const blob = `${input.title} ${input.text.slice(0, 3000)}`.toLowerCase();
  let score = 34;
  if (input.date) score += 10;
  if (input.applyUrl) score += 10;
  if (input.fee) score += 6;
  if (input.email) score += 4;
  if (STRONG_SIGNAL.test(blob)) score += 22;
  else if (WEAK_SIGNAL.test(blob)) score += 8;
  if (input.county && blob.includes(input.county.toLowerCase())) score += 6;
  if (/florida|georgia|\b(ga|fl)\b/.test(blob)) score += 4;
  if (!isVendorEvent(blob)) score -= 30;
  return Math.max(10, Math.min(97, score));
}

function guessCategory(text: string): string {
  if (/farmers|produce|grower/i.test(text)) return "farmers-market";
  if (/festival|fair/i.test(text)) return "festival";
  if (/campus|university|college|student/i.test(text)) return "campus";
  if (/craft|artisan|maker|handmade/i.test(text)) return "craft-market";
  return "market";
}

/* ------------------------------------------------------------------ types */

interface CountyRow {
  fips: string;
  name: string;
  state: string;
}

interface SourceRow {
  id: string;
  name: string;
  url: string;
  kind?: string;
  state: string | null;
  checks?: number;
  last_status?: string | null;
}

/**
 * Walk a sitemap index (two levels at most) and return its leaf sitemaps.
 * Each child is ranked so event-bearing sitemaps win the limited budget, and
 * every leaf keeps its own URL so relative <loc> values resolve correctly.
 */
async function collectSitemapDocs(
  rootUrl: string,
  budget: () => boolean,
  load: PageLoader,
  offset = 0,
): Promise<{ url: string; xml: string }[]> {
  const leaves: { url: string; xml: string }[] = [];
  const seen = new Set<string>();
  const queue: { url: string; depth: number }[] = [{ url: rootUrl, depth: 0 }];
  while (queue.length && leaves.length < 8 && budget()) {
    const { url, depth } = queue.shift()!;
    if (seen.has(url)) continue;
    seen.add(url);
    const xml = await load(url, 9000);
    if (!xml || !/<loc>/i.test(xml)) continue;
    if (!/<sitemapindex/i.test(xml)) {
      leaves.push({ url, xml });
      continue;
    }
    if (depth >= 2) continue;
    const ranked = [...xml.matchAll(/<loc>([^<]+)<\/loc>/gi)]
      .map((match) => resolveUrl(match[1], url))
      .filter((loc) => safeUrl(loc) && !SITEMAP_CHILD_SKIP.test(loc))
      .sort((a, b) => Number(SITEMAP_CHILD_HINT.test(b)) - Number(SITEMAP_CHILD_HINT.test(a)));
    // A blind index (hundreds of identically named children) cannot be covered
    // inside one sweep; skip it rather than burn the page budget on it.
    if (ranked.length > 200 && !ranked.some((loc) => SITEMAP_CHILD_HINT.test(loc))) continue;
    // Rotate the window so every child is eventually read, not just the first few.
    const start = ranked.length ? offset % ranked.length : 0;
    const children = [...ranked.slice(start), ...ranked.slice(0, start)].slice(0, 6);
    queue.push(...children.map((child) => ({ url: child, depth: depth + 1 })));
  }
  return leaves;
}

/**
 * Vendor portals are lists of calls rather than a single event. Follow their
 * application links one hop and extract a candidate from each.
 */
async function vendorPortalCandidates(
  html: string,
  baseUrl: string,
  sourceLabel: string,
  hooks: {
    fetch: PageLoader;
    isKnown: (url: string) => Promise<boolean>;
    isSeen: (url: string) => Promise<boolean>;
    markSeen: (url: string, status: string) => Promise<void>;
    onReject: (reason: string) => void;
    onSeenSkip: () => void;
  },
): Promise<Candidate[]> {
  const { fetch: load, isKnown, isSeen, markSeen, onReject, onSeenSkip } = hooks;
  const entries = [...html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)]
    .map((match) => ({
      href: resolveUrl(match[1], baseUrl).split("#")[0],
      label: stripTags(match[2]),
    }))
    .filter((a) => a.href && /vendor|exhibitor|applic|apply|register|booth/i.test(`${a.label} ${a.href}`))
    .filter((a) => !/\.(pdf|docx?|jpe?g|png|zip)$/i.test(a.href))
    .filter((a) => !/\/(login|signin|sign-in|account|cart|checkout)/i.test(a.href));
  const byLink = new Map<string, string>();
  for (const entry of entries) if (!byLink.has(entry.href)) byLink.set(entry.href, entry.label);
  // The newest season wins the limited fetch budget: highest year, then the
  // largest application id (application platforms issue ids in order).
  const yearOf = (text: string) => {
    const years = text.match(/20\d{2}/g)?.map(Number) ?? [];
    return years.length ? Math.max(...years) : 0;
  };
  const idOf = (href: string) => Number(href.match(/[?&]id=(\d+)/)?.[1] ?? 0);
  const unique = [...byLink.entries()]
    .map(([href, label]) => ({ href, label }))
    .filter((entry) => entry.href !== baseUrl)
    .sort(
      (a, b) =>
        yearOf(`${b.label} ${b.href}`) - yearOf(`${a.label} ${a.href}`) ||
        idOf(b.href) - idOf(a.href),
    );
  const out: Candidate[] = [];
  let fetched = 0;
  for (const { href: link } of unique) {
    if (out.length >= 3 || fetched >= 6) break;
    // Already-stored calls are skipped so later sweeps reach the rest of the list.
    if (await isKnown(link)) continue;
    // A recently-read link is not fetched again, so the budget moves down the list.
    if (await isSeen(link)) {
      onSeenSkip();
      continue;
    }
    fetched++;
    const pageHtml = await load(link);
    if (!pageHtml) {
      await markSeen(link, "unreachable");
      continue;
    }
    const page = extractPage(pageHtml, link);
    const text = `${page.title} ${page.text}`;
    if (!isVendorEvent(text)) {
      await markSeen(link, "no-vendor-intent");
      onReject("vendor-portal-no-vendor-intent");
      continue;
    }
    // Portals also link to hubs, add-on forms and marketing pages. A real call
    // carries an event date or an application deadline; those do not.
    if (!page.date && !page.deadline) {
      await markSeen(link, "undated");
      onReject("vendor-portal-undated");
      continue;
    }
    await markSeen(link, "passed");
    out.push(
      makeCandidate({
        title: (page.title || sourceLabel).slice(0, 140),
        date: page.date,
        endDate: page.endDate,
        url: link,
        applyUrl: page.applyUrl || link,
        email: page.email,
        fee: page.fee,
        deadline: page.deadline,
        location: page.location,
        notes: page.text.slice(0, 400),
        sourceLabel,
      }),
    );
  }
  return out;
}

/* ------------------------------------------------------------------ run */

export async function runScan(
  workspaceId: string,
  options: { agentId?: string; trigger?: string; maxCounties?: number } = {},
): Promise<ScanResult> {
  const started = Date.now();
  const startedAt = now();
  const agentId = options.agentId ?? `agt_${workspaceId}_screener`;
  const agent = await first<{ name: string; role: string; state: string }>(
    "SELECT name, role, state FROM agents WHERE id = ? AND workspace_id = ?",
    [agentId, workspaceId],
  );
  if (!agent) throw new Error("Agent not found");
  const agentName = agent.name;
  const runId = randomId("run");
  await run(
    `INSERT INTO runs (id, workspace_id, agent_id, trigger, status, started_at, stats_json, log_json)
     VALUES (?, ?, ?, ?, 'running', ?, '{}', '[]')`,
    [runId, workspaceId, agentId, options.trigger ?? "manual", startedAt],
  );
  await run("UPDATE agents SET status = 'running' WHERE id = ?", [agentId]);

  const budgetCounties = Math.max(1, Math.min(8, options.maxCounties ?? 4));
  const log: ScanLogEntry[] = [];
  const addLog = (level: ScanLogEntry["level"], message: string, from = agentName) => {
    log.push({ t: new Date().toISOString(), level, agent: from, message });
  };
  const deadline = started + RUN_BUDGET_MS;
  const discoveryOpen = () => Date.now() < deadline - VERIFY_RESERVE_MS;
  const verifyOpen = () => Date.now() < deadline;

  const stats: ScanResult["stats"] = {
    countiesScanned: 0,
    sourcesChecked: 0,
    pagesFetched: 0,
    cacheHits: 0,
    deadSkips: { missing: 0, blocked: 0, transient: 0 },
    discovered: 0,
    verified: 0,
    updated: 0,
    skipped: 0,
    errors: 0,
    feedLeads: 0,
    searchLeads: 0,
    vendorSources: 0,
    vendorLeads: 0,
    vendorLinksSeen: 0,
    sitemapSources: 0,
    sitemapPages: 0,
    sitemapLeads: 0,
    sitemapDocs: 0,
    parkedSources: 0,
    retrials: 0,
    rejections: {},
    durationMs: 0,
  };
  /** Every screened-out candidate records why, so rejections can be counted and shown. */
  const reject = (reason: string) => {
    stats.skipped++;
    stats.rejections[reason] = (stats.rejections[reason] ?? 0) + 1;
  };
  /**
   * Read a page through the shared, URL-keyed cache. A success is stored for
   * the page TTL; a failure is remembered as an empty row with its kind, for a
   * window that matches why it failed, so a dead URL is not refetched by every
   * sweep. Oversized documents pass through without a copy. A `fresh` read
   * skips the cache entirely, including the write, so a verification fetch can
   * never replace the shared copy with a challenge page.
   */
  const loadPageInto = async (url: string, timeoutMs = 8000, fresh = false) => {
    const key = safeUrl(url);
    if (!key) return null;
    if (!fresh) {
      const hit = await first<{
        body: string;
        fetched_at: string;
        failure: PageFailure | "";
        retry_after: number;
      }>("SELECT body, fetched_at, failure, retry_after FROM page_cache WHERE url = ?", [key]);
      if (hit) {
        // Each row kind has its own window, and a host's Retry-After stretches it.
        const hours = hit.failure ? FAILURE_TTL_HOURS[hit.failure] : PAGE_CACHE_TTL_HOURS;
        const until = Date.parse(hit.fetched_at) + Math.max(hours * HOUR_MS, hit.retry_after * 1000);
        if (Date.now() < until) {
          if (!hit.failure) {
            stats.cacheHits++;
            return hit.body;
          }
          // A remembered failure costs one row read instead of a doomed fetch.
          stats.deadSkips[hit.failure]++;
          return null;
        }
      }
      // A host under backoff is skipped for every link, however many the sweep
      // has queued. The per-URL row above still serves a body cached earlier.
      const wall = await first<{ failure: PageFailure }>(
        "SELECT failure FROM host_backoff WHERE host = ? AND until > ?",
        [new URL(key).hostname, Date.now()],
      );
      if (wall) {
        stats.deadSkips[wall.failure]++;
        return null;
      }
    }
    stats.pagesFetched++;
    const read = await fetchText(key, timeoutMs);
    if (!read.ok) await rememberHostBackoff(key, read);
    if (!fresh && (!read.ok || read.text.length <= MAX_CACHED_PAGE)) {
      await run(
        `INSERT INTO page_cache (url, body, fetched_at, failure, retry_after) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(url) DO UPDATE SET body = excluded.body, fetched_at = excluded.fetched_at,
           failure = excluded.failure, retry_after = excluded.retry_after`,
        [
          key,
          read.ok ? read.text : "",
          now(),
          read.ok ? "" : read.failure,
          read.ok ? 0 : (read.retryAfter ?? 0),
        ],
      );
    }
    return read.ok ? read.text : null;
  };
  const loadPage: PageLoader = (url, timeoutMs) => loadPageInto(url, timeoutMs, false);
  /**
   * Verification must never confirm a lead from the copy that produced it, so
   * it re-reads the organizer page from the network every time.
   */
  const loadFreshPage: PageLoader = (url, timeoutMs) => loadPageInto(url, timeoutMs, true);
  /** Park a source that has had a full trial and still produced nothing. */
  const parkIfDry = async (sourceId: string, sourceName: string, sweeps: number) => {
    const row = await sourceState(workspaceId, sourceId);
    if (!row || !row.active || row.items_found > 0 || row.checks < sweeps) return;
    // Parked for this workspace only: the source stays in rotation elsewhere.
    await setSourceState(workspaceId, sourceId, { active: 0, last_status: "challenged" });
    stats.parkedSources++;
    addLog(
      "warn",
      `${sourceName}: parked after ${row.checks} sweeps without a lead`,
      "Enrichment desk",
    );
  };

  try {
    const settingsRow = await first<{ data_json: string }>(
      "SELECT data_json FROM settings WHERE workspace_id = ?",
      [workspaceId],
    );
    let settings: WorkspaceSettings | null = null;
    try {
      settings = settingsRow ? (JSON.parse(settingsRow.data_json) as WorkspaceSettings) : null;
    } catch {
      settings = null;
    }
    const minScore = settings?.autopilot.minRelevance ?? DEFAULT_SETTINGS.autopilot.minRelevance;
    const states = settings?.scan.states?.length ? settings.scan.states : DEFAULT_SETTINGS.scan.states;

    // City → county lookup built from the workspace's existing catalog.
    const cityRows = await all<{ city: string; county: string; state: string }>(
      `SELECT DISTINCT city, county, state FROM opportunities
        WHERE workspace_id = ? AND county != '' AND city != ''`,
      [workspaceId],
    );
    const cityLookup = new Map<string, { county: string; state: string }>();
    for (const row of cityRows) {
      cityLookup.set(`${row.state}:${row.city.toLowerCase()}`, { county: row.county, state: row.state });
    }
    const countyRows = await all<CountyRow>("SELECT fips, name, state FROM counties");
    const stateByCounty = new Map(countyRows.map((c) => [c.name.toLowerCase(), c.state]));

    const inferLocation = (blob: string): { city: string; county: string; state: string } => {
      const stateMatch = blob.match(/\b(Georgia|Florida|GA|FL)\b/i);
      const state = stateMatch
        ? /florida|^fl$/i.test(stateMatch[1])
          ? "FL"
          : "GA"
        : "";
      const countyMatch = blob.match(/\b([A-Z][a-zA-Z]+(?:\s[A-Z][a-zA-Z]+)?)\s+County\b/);
      if (countyMatch) {
        const name = countyMatch[1];
        const countyState = stateByCounty.get(name.toLowerCase());
        if (countyState && (!state || countyState === state)) {
          return { city: "", county: name, state: countyState };
        }
      }
      const cityMatch = blob.match(/\b([A-Z][a-zA-Z]+(?:\s[A-Z][a-zA-Z]+)?),\s*(GA|FL|Georgia|Florida)\b/);
      if (cityMatch) {
        const st = /florida|^fl$/i.test(cityMatch[2]) ? "FL" : "GA";
        const known = cityLookup.get(`${st}:${cityMatch[1].toLowerCase()}`);
        return { city: cityMatch[1], county: known?.county ?? "", state: st };
      }
      return { city: "", county: "", state };
    };

    const todayIso = new Date().toISOString().slice(0, 10);
    // One shared set of stored URLs keeps every channel from re-reading pages it already has.
    let knownUrls: Set<string> | null = null;
    const loadKnownUrls = async (): Promise<Set<string>> => {
      if (!knownUrls) {
        knownUrls = new Set(
          (await all<{ url: string }>(
            "SELECT url FROM opportunities WHERE workspace_id = ? AND url != ''",
            [workspaceId],
          )).map((row) => row.url),
        );
      }
      return knownUrls;
    };
    const insertCandidate = async (candidate: Candidate) => {
      if (candidate.score < minScore) {
        reject("below-fit-floor");
        return false;
      }
      // A market that already happened is not an opportunity.
      if (candidate.date && candidate.date < todayIso) {
        reject("past-date");
        return false;
      }
      if (NOT_A_MARKET.test(`${candidate.title} ${candidate.notes}`)) {
        reject("not-a-market");
        return false;
      }
      const key = dedupeKey(candidate.title, candidate.city || candidate.county, candidate.date);
      const existing = await first<{ id: string }>(
        "SELECT id FROM opportunities WHERE workspace_id = ? AND dedupe_key = ?",
        [workspaceId, key],
      );
      if (existing) {
        reject("duplicate");
        return false;
      }
      const stamp = now();
      const category = guessCategory(`${candidate.title} ${candidate.notes}`);
      await run(
        `INSERT OR IGNORE INTO opportunities
          (id, workspace_id, title, org, state, city, county, event_date, end_date, time, location, category, type, fee, deadline, url, registration_url, email, source, source_type, verified, relevance, status, notes, agent_id, discovered_at, updated_at, dedupe_key)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'agent-scan', 0, ?, 'new', ?, ?, ?, ?, ?)`,
        [
          randomId("opp"),
          workspaceId,
          candidate.title,
          candidate.sourceLabel,
          candidate.state || "GA",
          candidate.city,
          candidate.county,
          candidate.date,
          candidate.endDate,
          candidate.location.slice(0, 160),
          category,
          category,
          candidate.fee,
          candidate.deadline,
          candidate.url,
          candidate.applyUrl,
          candidate.email,
          candidate.sourceLabel,
          candidate.score,
          candidate.notes,
          agentId,
          stamp,
          stamp,
          key,
        ],
      );
      stats.discovered++;
      (await loadKnownUrls()).add(candidate.url);
      addLog(
        "success",
        `New lead${candidate.county ? ` in ${candidate.county} County` : ""}: “${candidate.title}” (fit ${candidate.score})`,
      );
      return true;
    };

    const stateList = states.map(() => "?").join(", ");

    /* ---------------------------------------------- 0. re-trials */
    // A parked source gets one more trial after its cooldown: one at a time,
    // inside the workspace's states, with a fresh probation window.
    const retrialCutoff = new Date(Date.now() - RETRIAL_DAYS * 86_400_000).toISOString();
    const onTrial = await count(
      `SELECT COUNT(*) AS n ${SOURCE_FROM}
        WHERE COALESCE(o.active, s.active) = 1 AND COALESCE(o.last_status, s.last_status) = 'retrial'`,
      [workspaceId],
    );
    if (onTrial === 0 && discoveryOpen()) {
      const retrial = await first<{ id: string; name: string }>(
        `SELECT s.id, s.name ${SOURCE_FROM}
          WHERE COALESCE(o.active, s.active) = 0 AND COALESCE(o.last_status, s.last_status) = 'challenged'
            AND (s.state IS NULL OR s.state IN (${stateList}))
            AND (COALESCE(o.last_checked_at, s.last_checked_at) IS NULL
                 OR COALESCE(o.last_checked_at, s.last_checked_at) <= ?)
          ORDER BY COALESCE(o.last_checked_at, s.last_checked_at) ASC LIMIT 1`,
        [workspaceId, ...states, retrialCutoff],
      );
      if (retrial) {
        await setSourceState(workspaceId, retrial.id, {
          active: 1,
          checks: 0,
          last_status: "retrial",
        });
        stats.retrials++;
        addLog(
          "info",
          `${retrial.name}: back on trial with a fresh probation window`,
          "Enrichment desk",
        );
      }
    }

    /* ---------------------------------------------- 1. source registry crawl */
    // Each channel gets a fixed share of the sweep so neither starves the other.
    const vendorSources = await all<SourceRow>(
      `SELECT ${SOURCE_COLUMNS} ${SOURCE_FROM}
        WHERE COALESCE(o.active, s.active) = 1 AND s.kind = 'vendor'
          AND (s.state IS NULL OR s.state IN (${stateList}))
        ORDER BY checks ASC,
          CASE WHEN COALESCE(o.last_checked_at, s.last_checked_at) IS NULL THEN 0 ELSE 1 END,
          COALESCE(o.last_checked_at, s.last_checked_at) ASC
        LIMIT 2`,
      [workspaceId, ...states],
    );
    const registrySources = await all<SourceRow>(
      `SELECT ${SOURCE_COLUMNS} ${SOURCE_FROM}
        WHERE COALESCE(o.active, s.active) = 1 AND s.kind NOT IN ('sitemap', 'vendor')
          AND (s.state IS NULL OR s.state IN (${stateList}))
        ORDER BY checks ASC,
          CASE WHEN COALESCE(o.last_checked_at, s.last_checked_at) IS NULL THEN 0 ELSE 1 END,
          COALESCE(o.last_checked_at, s.last_checked_at) ASC
        LIMIT 4`,
      [workspaceId, ...states],
    );
    const sources = [...vendorSources, ...registrySources];
    addLog(
      "info",
      hasSearchProvider()
        ? `Sweep started · ${registrySources.length} registry sources + ${vendorSources.length} vendor portals + county web search · budget ${budgetCounties} counties`
        : `Sweep started · ${registrySources.length} registry sources + ${vendorSources.length} vendor portals (add SERPER_API_KEY for county web search)`,
      "Screening desk",
    );

    // Vendor-portal links are remembered so a rejected page is not re-fetched
    // every sweep; the TTL lets a call that later gains a date be picked up.
    const seenCutoff = new Date(Date.now() - SEEN_LINK_TTL_DAYS * 86_400_000).toISOString();
    const seenCache = new Map<string, Set<string>>();
    const loadSeen = async (sourceId: string): Promise<Set<string>> => {
      let set = seenCache.get(sourceId);
      if (!set) {
        set = new Set(
          (await all<{ url: string }>(
            "SELECT url FROM source_links WHERE source_id = ? AND last_seen_at >= ?",
            [sourceId, seenCutoff],
          )).map((row) => row.url),
        );
        seenCache.set(sourceId, set);
      }
      return set;
    };
    const markSeen = async (sourceId: string, url: string, status: string) => {
      await run(
        `INSERT INTO source_links (source_id, url, status, last_seen_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(source_id, url) DO UPDATE SET status = excluded.status, last_seen_at = excluded.last_seen_at`,
        [sourceId, url, status, now()],
      );
      (await loadSeen(sourceId)).add(url);
    };

    // Fetch in parallel so a sweep can cover more of the registry inside the budget.
    const fetched = await mapLimit(sources, 3, async (source) => ({
      source,
      html: await loadPage(source.url),
    }));
    for (const { source, html } of fetched) {
      if (!discoveryOpen()) break;
      stats.sourcesChecked++;
      const isVendorPortal = source.kind === "vendor";
      if (isVendorPortal) stats.vendorSources++;
      if (!html) {
        stats.errors++;
        // Count the attempt, or a dead source keeps winning the rotation.
        await recordSourceSweep(workspaceId, source.id, { status: "unreachable", checks: 1 });
        addLog("warn", `${source.name}: could not be reached`, "Enrichment desk");
        continue;
      }

      let candidates: Candidate[] = [];
      const trimmed = html.trimStart();

      if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
        try {
          candidates = localistCandidates(JSON.parse(trimmed), source.name);
        } catch {
          candidates = [];
        }
      } else if (/<rss|<feed|<rdf:RDF/i.test(trimmed.slice(0, 400))) {
        candidates = parseFeed(html, source.url, source.name);
      } else if (source.kind === "vendor") {
        candidates = await vendorPortalCandidates(html, source.url, source.name, {
          fetch: loadPage,
          isKnown: async (link) => (await loadKnownUrls()).has(link),
          isSeen: async (link) => (await loadSeen(source.id)).has(link),
          markSeen: (link, status) => markSeen(source.id, link, status),
          onReject: reject,
          onSeenSkip: () => {
            stats.vendorLinksSeen++;
          },
        });
      } else {
        candidates = jsonLdCandidates(html, source.url, source.name);
        // Some Localist themes render no JSON-LD; ask their JSON API instead.
        if (!candidates.length && /localist/i.test(html)) {
          try {
            const origin = new URL(source.url).origin;
            const api = await loadPage(`${origin}/api/2/events?days=120&pp=100`);
            if (api) candidates = localistCandidates(JSON.parse(api), source.name);
          } catch {
            /* ignore */
          }
        }
      }

      let accepted = 0;
      for (const raw of candidates.slice(0, 40)) {
        if (accepted >= 3) break;
        if (!raw.title || !raw.url || !safeUrl(raw.url)) {
          reject("feed-malformed");
          continue;
        }
        if (!isVendorEvent(`${raw.title} ${raw.notes}`)) {
          reject("feed-no-vendor-intent");
          continue;
        }
        const located = inferLocation(`${raw.location} ${raw.notes} ${raw.title}`);
        const candidate: Candidate = {
          ...raw,
          sourceLabel: raw.sourceLabel || source.name,
          city: located.city,
          county: located.county,
          state:
            located.state ||
            source.state ||
            (/university of florida|florida|\bfl\b|miami|tampa|orlando|fiu|fau|ucf|unf|fscj/i.test(source.name + source.url)
              ? "FL"
              : "GA"),
          deadline: findDate(raw.notes.match(/deadline[^.]{0,80}/i)?.[0] ?? ""),
        };
        candidate.score = scoreCandidate({
          title: candidate.title,
          text: `${candidate.notes} ${candidate.location}`,
          date: candidate.date,
          applyUrl: candidate.applyUrl,
          fee: candidate.fee,
          email: candidate.email,
          county: candidate.county,
        });
        if (await insertCandidate(candidate)) accepted++;
      }
      if (isVendorPortal) stats.vendorLeads += accepted;
      else stats.feedLeads += accepted;
      await recordSourceSweep(workspaceId, source.id, {
        status: "ok",
        leads: accepted,
        checks: 1,
      });
      addLog(
        accepted ? "success" : "info",
        `${source.name}: ${candidates.length} feed items reviewed, ${accepted} vendor leads kept`,
        "Enrichment desk",
      );
      await parkIfDry(source.id, source.name, FEED_PROBATION_SWEEPS);
    }

    /* ---------------------------------------------- 2. county web search */
    if (hasSearchProvider() && discoveryOpen()) {
      const countyScope = agent.role === "scout" ? agent.state : (states[0] ?? "GA");
      const targets = await all<CountyRow>(
        `SELECT c.fips, c.name, c.state
           FROM counties c
           LEFT JOIN county_coverage cc ON cc.workspace_id = ? AND cc.county_fips = c.fips
          WHERE (? = 'GA+FL' OR c.state = ?)
          GROUP BY c.fips
          ORDER BY CASE WHEN cc.last_scanned_at IS NULL THEN 0 ELSE 1 END, cc.last_scanned_at ASC
          LIMIT ?`,
        [workspaceId, countyScope, countyScope, budgetCounties],
      );

      for (const county of targets) {
        if (!discoveryOpen()) break;
        stats.countiesScanned++;
        const hits: SearchHit[] = [];
        for (const query of [
          `${county.name} County ${county.state} vendor market festival 2026 application`,
          `${county.name} ${county.state} arts crafts fair vendor registration`,
        ]) {
          hits.push(...(await searchWeb(query)));
          if (hits.length >= 8) break;
        }
        const seen = new Set<string>();
        let accepted = 0;
        for (const hit of hits.slice(0, 8)) {
          const clean = safeUrl(hit.url);
          if (!clean || seen.has(clean.split("?")[0])) continue;
          seen.add(clean.split("?")[0]);
          if (/facebook\.com|instagram\.com|pinterest\.|youtube\.|tiktok\./i.test(clean)) {
            reject("social-media");
            continue;
          }
          if (!isVendorEvent(`${hit.title} ${hit.snippet} ${hit.url}`)) {
            reject("search-no-vendor-intent");
            continue;
          }
          const html = await loadPage(clean);
          if (!html) {
            stats.errors++;
            continue;
          }
          const page = extractPage(html, clean);
          const blob = `${hit.title} ${page.title} ${page.text.slice(0, 2500)}`;
          const located = inferLocation(blob);
          const candidate: Candidate = {
            title: (page.title || hit.title).slice(0, 140),
            date: page.date,
            endDate: page.endDate,
            url: clean,
            applyUrl: page.applyUrl,
            email: page.email,
            fee: page.fee,
            deadline: page.deadline,
            location: page.location,
            city: located.city || county.name,
            county: located.county || county.name,
            state: located.state || county.state,
            notes: hit.snippet || page.text.slice(0, 220),
            sourceLabel: `Scout: ${agentName}`,
            score: scoreCandidate({
              title: `${hit.title} ${page.title}`,
              text: blob,
              date: page.date,
              applyUrl: page.applyUrl,
              fee: page.fee,
              email: page.email,
              county: county.name,
            }),
          };
          if (await insertCandidate(candidate)) accepted++;
        }
        stats.searchLeads += accepted;
        await run(
          `UPDATE county_coverage SET last_scanned_at = ?, sources_checked = sources_checked + ?,
             found = found + ? WHERE workspace_id = ? AND county_fips = ?`,
          [now(), seen.size, accepted, workspaceId, county.fips],
        );
        addLog(
          accepted ? "success" : "info",
          `${county.name} County ${county.state}: ${seen.size} sources reviewed, ${accepted} new leads`,
        );
      }
    }

    /* ---------------------------------------------- 2b. sitemap discovery */
    if (discoveryOpen()) {
      const sitemapSources = await all<SourceRow>(
        `SELECT ${SOURCE_COLUMNS} ${SOURCE_FROM}
          WHERE COALESCE(o.active, s.active) = 1 AND s.kind = 'sitemap'
            AND (s.state IS NULL OR s.state IN (${stateList}))
          ORDER BY CASE WHEN COALESCE(o.last_checked_at, s.last_checked_at) IS NULL THEN 0 ELSE 1 END,
            COALESCE(o.last_checked_at, s.last_checked_at) ASC
          LIMIT 3`,
        [workspaceId, ...states],
      );
      for (const source of sitemapSources) {
        if (!discoveryOpen()) break;
        stats.sitemapSources++;
        // A source on re-trial keeps that status until it parks or produces a lead.
        const onRetrial = source.last_status === "retrial";
        let sitemapUrl = "";
        try {
          sitemapUrl = `${new URL(source.url).origin}/sitemap.xml`;
        } catch {
          await recordSourceSweep(workspaceId, source.id, { status: "invalid" });
          continue;
        }
        // Indexes nest; each leaf keeps its own URL so relative <loc>s resolve.
        const docs = await collectSitemapDocs(
          sitemapUrl,
          discoveryOpen,
          loadPage,
          Number(source.checks ?? 0) * 6,
        );
        stats.sitemapDocs += docs.length;
        const locations = [
          ...new Set(
            docs
              .flatMap((doc) =>
                [...doc.xml.matchAll(/<loc>([^<]+)<\/loc>/gi)].map((match) =>
                  resolveUrl(match[1], doc.url),
                ),
              )
              .filter((loc) => safeUrl(loc))
              .filter((loc) =>
                /(farmers?-market|vendor|special-events?|events?|festivals?|craft-fair|arts?-festival|calendar|market|community|recreation)/i.test(loc),
              )
              .filter((loc) => !/\/(meeting|agenda|minutes|permit|employment|job|news|police|fire|library|parks?-and-rec\/facilities|rfp|bids?)/i.test(loc)),
          ),
        ]
          .sort((a, b) => locationRank(b) - locationRank(a))
          .slice(0, 60);
        if (!locations.length) {
          const exhausted = !discoveryOpen();
          await recordSourceSweep(workspaceId, source.id, {
            status: onRetrial ? "retrial" : "empty",
            checks: exhausted ? 0 : 1,
          });
          addLog(
            "info",
            `${source.name}: ${docs.length} readable sitemaps, no event URLs matched`,
            "Enrichment desk",
          );
          if (!exhausted) await parkIfDry(source.id, source.name, SITEMAP_PROBATION_SWEEPS);
          continue;
        }
        const known = await loadKnownUrls();
        let checked = 0;
        let found = 0;
        let budgetHit = false;
        for (const loc of locations) {
          if (checked >= 3 || !discoveryOpen()) {
            budgetHit = !discoveryOpen();
            break;
          }
          if (known.has(loc)) continue;
          checked++;
          const pageHtml = await loadPage(loc);
          if (!pageHtml) {
            stats.errors++;
            continue;
          }
          const page = extractPage(pageHtml, loc);
          const text = `${page.title} ${page.text}`;
          const genericTitle =
            /^(vendor|vendors|vendor (information|info)( sheet)?|special events?|events?|calendar|festivals?|markets?|home|apply|application|departments?|neighborhoods?|government|services|about|contact|news)\b/i.test(
              page.title.trim(),
            );
          if (!isVendorEvent(text)) {
            reject("sitemap-no-vendor-intent");
            continue;
          }
          if (genericTitle && !page.date) {
            reject("sitemap-generic-page");
            continue;
          }
          if (!page.date && !(page.fee && page.applyUrl)) {
            reject("sitemap-undated");
            continue;
          }
          const located = inferLocation(`${page.location} ${page.text.slice(0, 3000)}`);
          const candidate: Candidate = {
            title: page.title.slice(0, 140) || "Vendor opportunity",
            date: page.date,
            endDate: page.endDate,
            url: loc,
            applyUrl: page.applyUrl,
            email: page.email,
            fee: page.fee,
            deadline: page.deadline,
            location: page.location,
            city: located.city,
            county: located.county,
            state: located.state || source.state || "GA",
            notes: page.text.slice(0, 240),
            sourceLabel: source.name,
            score: scoreCandidate({
              title: page.title,
              text,
              date: page.date,
              applyUrl: page.applyUrl,
              fee: page.fee,
              email: page.email,
              county: located.county,
            }),
          };
          if (await insertCandidate(candidate)) found++;
        }
        stats.sitemapPages += checked;
        stats.sitemapLeads += found;
        // A sweep cut short by the budget is not a fair trial, so it is not counted.
        await recordSourceSweep(workspaceId, source.id, {
          status: found || !onRetrial ? "ok" : "retrial",
          leads: found,
          checks: budgetHit ? 0 : 1,
        });
        addLog(
          found ? "success" : "info",
          `${source.name}: ${docs.length} sitemaps, ${locations.length} event URLs matched, ${checked} opened, ${found} new`,
          "Enrichment desk",
        );
        if (!budgetHit) await parkIfDry(source.id, source.name, SITEMAP_PROBATION_SWEEPS);
      }
    }

    /* ---------------------------------------------- 3. verification pass */
    if (verifyOpen()) {
      const toVerify = await all<{ id: string; title: string; url: string }>(
        `SELECT id, title, url FROM opportunities
          WHERE workspace_id = ? AND verified = 0 AND url != ''
          ORDER BY relevance DESC LIMIT 3`,
        [workspaceId],
      );
      for (const lead of toVerify) {
        if (!verifyOpen()) break;
        const html = await loadFreshPage(lead.url);
        if (!html) {
          stats.errors++;
          continue;
        }
        const page = extractPage(html, lead.url);
        const tokens = lead.title.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 3);
        const blob = `${page.title} ${page.text}`.toLowerCase();
        const matches = tokens.filter((t) => blob.includes(t)).length;
        const confirmed = tokens.length > 0 && matches / tokens.length >= 0.6;
        if (confirmed) {
          stats.verified++;
          await run(
            `UPDATE opportunities SET verified = 1, verified_at = ?, updated_at = ?,
               email = CASE WHEN email = '' THEN ? ELSE email END,
               fee = CASE WHEN fee = '' THEN ? ELSE fee END,
               deadline = CASE WHEN deadline = '' THEN ? ELSE deadline END,
               registration_url = CASE WHEN registration_url = '' THEN ? ELSE registration_url END
             WHERE id = ? AND workspace_id = ?`,
            [now(), now(), page.email, page.fee, page.deadline, page.applyUrl, lead.id, workspaceId],
          );
          addLog("success", `Verified “${lead.title}” against the organizer page`, "Screening desk");
        } else {
          stats.updated++;
          await run(
            "UPDATE opportunities SET updated_at = ?, relevance = CASE WHEN relevance - 4 < 20 THEN 20 ELSE relevance - 4 END WHERE id = ? AND workspace_id = ?",
            [now(), lead.id, workspaceId],
          );
          addLog("warn", `Could not confirm “${lead.title}” — queued for the next pass`, "Screening desk");
        }
      }
    }

    stats.durationMs = Date.now() - started;
    const finished = now();
    await run(
      "UPDATE runs SET status = 'completed', finished_at = ?, stats_json = ?, log_json = ? WHERE id = ?",
      [finished, JSON.stringify(stats), JSON.stringify(log), runId],
    );
    const agentRow = await first<{ stats_json: string | null }>(
      "SELECT stats_json FROM agents WHERE id = ?",
      [agentId],
    );
    let agentStats: Record<string, unknown> = {};
    try {
      agentStats = JSON.parse(agentRow?.stats_json || "{}") as Record<string, unknown>;
    } catch {
      agentStats = {};
    }
    const statNumber = (key: string) => {
      const value = Number(agentStats[key]);
      return Number.isFinite(value) ? value : 0;
    };
    agentStats.found = statNumber("found") + stats.discovered;
    agentStats.verified = statNumber("verified") + stats.verified;
    agentStats.runs = statNumber("runs") + 1;
    await run(
      "UPDATE agents SET status = 'idle', last_run_at = ?, stats_json = ? WHERE id = ?",
      [finished, JSON.stringify(agentStats), agentId],
    );
    const deadKinds = (Object.keys(stats.deadSkips) as PageFailure[]).filter(
      (kind) => stats.deadSkips[kind] > 0,
    );
    const deadTotal = deadKinds.reduce((n, kind) => n + stats.deadSkips[kind], 0);
    addLog(
      "success",
      `Sweep complete · ${stats.discovered} new from ${stats.pagesFetched} pages (${stats.cacheHits} cached${deadTotal ? `, ${deadTotal} dead skipped: ${deadKinds.map((kind) => `${stats.deadSkips[kind]} ${kind}`).join(", ")}` : ""}) · ${stats.verified} verified · ${stats.sourcesChecked} sources · ${stats.countiesScanned} counties · ${(stats.durationMs / 1000).toFixed(1)}s`,
      "Orchestrator",
    );
    const topRejections = Object.entries(stats.rejections)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);
    if (topRejections.length) {
      addLog(
        "info",
        `Screened out ${stats.skipped} candidates · ${topRejections.map(([reason, n]) => `${reason} ${n}`).join(" · ")}`,
        "Screening desk",
      );
    }
    return { runId, status: "completed", stats, log };
  } catch (err) {
    stats.errors++;
    stats.durationMs = Date.now() - started;
    const message = err instanceof Error ? err.message : "Unknown scan failure";
    addLog("error", message);
    await run(
      "UPDATE runs SET status = 'failed', finished_at = ?, stats_json = ?, log_json = ? WHERE id = ?",
      [now(), JSON.stringify(stats), JSON.stringify(log), runId],
    ).catch(() => undefined);
    await run("UPDATE agents SET status = 'error' WHERE id = ?", [agentId]).catch(() => undefined);
    return { runId, status: "failed", stats, log };
  }
}

export async function latestRun(workspaceId: string) {
  return first<{
    id: string;
    status: string;
    started_at: string;
    finished_at: string | null;
    stats_json: string;
    log_json: string;
    agent_name: string;
  }>(
    `SELECT r.id, r.status, r.started_at, r.finished_at, r.stats_json, r.log_json,
            COALESCE(a.name,'Fleet') AS agent_name
       FROM runs r LEFT JOIN agents a ON a.id = r.agent_id
      WHERE r.workspace_id = ? ORDER BY r.started_at DESC LIMIT 1`,
    [workspaceId],
  );
}
