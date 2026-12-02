/**
 * How long a page read is trusted. The sweep enforces these windows and the
 * yield board explains them, so both read this module and the copy cannot drift
 * from the cache.
 */

/** Why a read produced no usable page. */
export type PageFailure = "missing" | "blocked" | "transient";

export const PAGE_FAILURES = ["missing", "blocked", "transient"] as const;

export const HOUR_MS = 3_600_000;

/**
 * Pages are cached by URL only, so a page one workspace reads is free for every
 * other workspace inside this window. A workspace's own next sweep is usually
 * a day later, so the win comes from tenants overlapping, not from self-repeats.
 */
export const PAGE_CACHE_TTL_HOURS = 6;

/**
 * A failed read is remembered so the same URL is not re-fetched by every sweep
 * before anything has changed: a 404 or a non-HTML document for a day, a
 * refusal or bot wall for six hours, a timeout or 5xx for one. Short enough
 * that a page that comes back is picked up the same day.
 */
export const FAILURE_TTL_HOURS: Record<PageFailure, number> = {
  missing: 24,
  blocked: 6,
  transient: 1,
};

/** A host asking us to stay away longer than this is not remembered longer. */
export const RETRY_AFTER_CAP_HOURS = 24;

/** Longest window a row can be under; the prune pass must not drop one sooner. */
export const PAGE_CACHE_MAX_TTL_HOURS = Math.max(
  RETRY_AFTER_CAP_HOURS,
  ...Object.values(FAILURE_TTL_HOURS),
);
