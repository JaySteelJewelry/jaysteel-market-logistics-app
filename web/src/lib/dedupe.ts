import crypto from "node:crypto";

/** Stable key for the same market found through different sources or runs. */
export function dedupeKey(title: string, city: string, date: string): string {
  return crypto
    .createHash("sha1")
    .update(`${title}|${city}|${date}`.toLowerCase().replace(/[^a-z0-9|]/g, ""))
    .digest("hex")
    .slice(0, 20);
}
