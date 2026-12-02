export type StateCode = "GA" | "FL";

export type Plan = "scout" | "pro" | "agency";

export interface County {
  fips: string;
  state: StateCode;
  name: string;
  lat: number;
  lng: number;
  population: number;
}

/** Row shape of the opportunities table (snake_case, matching SQL). */
export interface Opportunity {
  id: string;
  workspace_id: string;
  title: string;
  org: string;
  state: StateCode;
  city: string;
  county: string;
  event_date: string;
  end_date: string;
  time: string;
  location: string;
  category: string;
  type: string;
  fee: string;
  deadline: string;
  url: string;
  registration_url: string;
  email: string;
  source: string;
  source_type: string;
  verified: number;
  verified_at: string | null;
  relevance: number;
  status: "new" | "reviewing" | "applied" | "accepted" | "declined" | "skipped";
  notes: string;
  agent_id: string | null;
  discovered_at: string;
  updated_at: string;
  saved: number;
  applied_at: string | null;
  dedupe_key: string;
}

export interface Agent {
  id: string;
  workspace_id: string;
  name: string;
  role: "scout" | "screener" | "enricher" | "applications";
  state: StateCode | "GA+FL";
  region: string;
  status: "idle" | "running" | "paused" | "error";
  cadence: string;
  last_run_at: string | null;
  counties_json: string;
  stats_json: string;
  created_at: string;
}

export interface ScanRun {
  id: string;
  workspace_id: string;
  agent_id: string;
  trigger: string;
  status: "running" | "completed" | "failed";
  started_at: string;
  finished_at: string | null;
  stats_json: string;
  log_json: string;
}

export interface Application {
  id: string;
  workspace_id: string;
  event_id: string;
  status: "ready" | "submitted" | "accepted" | "declined" | "paid" | "withdrawn";
  channel: "email" | "portal" | "mail";
  recipient: string;
  subject: string;
  body: string;
  fee: string;
  created_at: string;
  updated_at: string;
}

export interface VendorProfile {
  businessName: string;
  contactName: string;
  email: string;
  phone: string;
  website: string;
  address: string;
  city: string;
  state: string;
  category: string;
  products: string;
  booth: string;
  power: boolean;
  insurance: string;
  license: string;
  ein: string;
  pitch: string;
  priorMarkets: string;
  social: string;
}

export interface WorkspaceSettings {
  autopilot: {
    enabled: boolean;
    cadence: "hourly" | "daily" | "weekly";
    minRelevance: number;
  };
  /** Email digest for application deadlines. */
  alerts: {
    enabled: boolean;
    daysBefore: number;
  };
  /** Which states the fleet is allowed to sweep. */
  scan: {
    states: StateCode[];
  };
}

export interface AuthContext {
  user: {
    id: string;
    email: string;
    name: string;
    createdAt: string;
  };
  workspace: {
    id: string;
    name: string;
    slug: string;
    plan: Plan;
    createdAt: string;
  };
  role: "owner" | "admin" | "member";
  sessionId: string;
}
