import type { VendorProfile, WorkspaceSettings } from "./types";

/** Defaults used when a workspace has no stored settings yet. */
export const DEFAULT_SETTINGS: WorkspaceSettings = {
  autopilot: { enabled: true, cadence: "daily", minRelevance: 55 },
  alerts: { enabled: true, daysBefore: 7 },
  scan: { states: ["GA", "FL"] },
};

export const EMPTY_PROFILE: VendorProfile = {
  businessName: "",
  contactName: "",
  email: "",
  phone: "",
  website: "",
  address: "",
  city: "",
  state: "",
  category: "",
  products: "",
  booth: "",
  power: false,
  insurance: "",
  license: "",
  ein: "",
  pitch: "",
  priorMarkets: "",
  social: "",
};
