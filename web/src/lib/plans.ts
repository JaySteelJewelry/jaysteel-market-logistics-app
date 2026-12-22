import type { Plan } from "./types";

/** Single source of truth for plan pricing and enforcement. Client-safe. */
interface PlanLimit {
  seats: number;
  scansPerMonth: number;
  pagesPerScan: number;
  price: number;
  label: string;
}

export const PLAN_LIMITS = {
  scout: { seats: 1, scansPerMonth: 300, pagesPerScan: 12, price: 0, label: "Scout" },
  pro: { seats: 5, scansPerMonth: 3000, pagesPerScan: 30, price: 79, label: "Pro" },
  agency: { seats: 25, scansPerMonth: 15000, pagesPerScan: 60, price: 249, label: "Agency" },
} as const satisfies Record<Plan, PlanLimit>;
