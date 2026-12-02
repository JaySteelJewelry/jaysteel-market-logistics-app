"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { Badge, Progress } from "@/components/ui";
import { PLAN_LIMITS } from "@/lib/plans";
import type { VendorProfile, WorkspaceSettings } from "@/lib/types";
import { formatDate, relativeTime } from "@/lib/format";

type Member = { id: string; name: string; email: string; role: string; joined: string };
type Invite = { id: string; email: string; role: string; created_at: string };
type ApiKey = { id: string; name: string; prefix: string; created_at: string; last_used_at: string | null; revoked_at: string | null };
type Session = { id: string; created_at: string; expires_at: string; user_agent: string | null; ip: string | null };
type AuditEntry = { id: string; action: string; detail: string; created_at: string; ip: string | null; user_name: string | null };

const TABS = [
  ["workspace", "Workspace"],
  ["vendor", "Vendor profile"],
  ["autopilot", "Autopilot"],
  ["team", "Team"],
  ["api", "API"],
  ["billing", "Plan & usage"],
  ["security", "Security"],
  ["audit", "Audit log"],
] as const;

export function SettingsView({
  initialTab,
  workspace,
  settings,
  profile,
  members,
  invites,
  keys,
  sessions,
  audit,
  usage,
  currentSessionId,
  role,
  email,
}: {
  initialTab: string;
  workspace: { name: string; plan: string; timezone: string };
  settings: WorkspaceSettings;
  profile: VendorProfile;
  members: Member[];
  invites: Invite[];
  keys: ApiKey[];
  sessions: Session[];
  audit: AuditEntry[];
  usage: { scans: number; seats: number };
  currentSessionId: string | null;
  role: string;
  email: string;
}) {
  const [tab, setTab] = useState(TABS.some(([key]) => key === initialTab) ? initialTab : "workspace");
  const isAdmin = role !== "member";

  return (
    <div className="grid gap-4 lg:grid-cols-[228px_1fr]">
      <nav className="card h-fit overflow-hidden p-1.5 lg:sticky lg:top-6">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`block w-full rounded-lg px-3 py-2 text-left text-[12px] transition-colors ${
              tab === key ? "bg-signal/10 font-semibold text-paper ring-1 ring-signal/15" : "text-mist hover:bg-white/5 hover:text-paper"
            }`}
          >
            {label}
          </button>
        ))}
        {!isAdmin && (
          <p className="px-3 py-2 text-[10px] leading-relaxed text-mist-dim">
            You are a member. Changing workspace settings requires an admin role.
          </p>
        )}
      </nav>

      <div className="min-w-0 space-y-4">
        {tab === "workspace" && <WorkspaceTab workspace={workspace} isAdmin={isAdmin} />}
        {tab === "vendor" && <VendorTab profile={profile} />}
        {tab === "autopilot" && <AutopilotTab settings={settings} isAdmin={isAdmin} />}
        {tab === "team" && <TeamTab members={members} invites={invites} isAdmin={isAdmin} plan={workspace.plan} />}
        {tab === "api" && <ApiTab keys={keys} isAdmin={isAdmin} />}
        {tab === "billing" && <BillingTab plan={workspace.plan} usage={usage} isAdmin={isAdmin} />}
        {tab === "security" && (
          <SecurityTab sessions={sessions} currentSessionId={currentSessionId} email={email} />
        )}
        {tab === "audit" && <AuditTab audit={audit} />}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- helpers */

function useSave() {
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const router = useRouter();

  const save = async (url: string, body: unknown, method: "PATCH" | "POST" = "PATCH") => {
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch(url, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({ tone: "error", text: data.error ?? "Could not save changes." });
        return null;
      }
      setMessage({ tone: "ok", text: "Saved." });
      router.refresh();
      return data as Record<string, unknown>;
    } catch {
      setMessage({ tone: "error", text: "The server did not respond." });
      return null;
    } finally {
      setSaving(false);
    }
  };

  return { saving, message, save };
}

function Notice({ message }: { message: { tone: "ok" | "error"; text: string } | null }) {
  if (!message) return null;
  return (
    <div
      className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-[11px] ${
        message.tone === "ok"
          ? "border-signal/25 bg-signal/[0.06] text-signal"
          : "border-rose/25 bg-rose/[0.06] text-rose"
      }`}
    >
      {message.tone === "ok" ? <CheckCircle2 size={13} className="mt-0.5" /> : <AlertTriangle size={13} className="mt-0.5" />}
      {message.text}
    </div>
  );
}

function SectionCard({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <section className="card overflow-hidden">
      <header className="border-b border-line px-4 py-3">
        <h2 className="text-[13px] font-semibold">{title}</h2>
        {description && <p className="mt-0.5 text-[11px] leading-relaxed text-mist">{description}</p>}
      </header>
      <div className="p-4">{children}</div>
      {footer && <div className="flex justify-end gap-2 border-t border-line bg-[#090e12] px-4 py-2.5">{footer}</div>}
    </section>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[10px] text-mist-dim">{hint}</span>}
    </label>
  );
}

/* ---------------------------------------------------------------- workspace */

function WorkspaceTab({
  workspace,
  isAdmin,
}: {
  workspace: { name: string; timezone: string };
  isAdmin: boolean;
}) {
  const [name, setName] = useState(workspace.name);
  const [timezone, setTimezone] = useState(workspace.timezone || "America/New_York");
  const { saving, message, save } = useSave();

  return (
    <SectionCard
      title="Workspace"
      description="Your team's home base. Names and timezone show up across the app."
      footer={
        <button
          type="button"
          disabled={saving || !isAdmin}
          onClick={() => save("/api/settings", { section: "workspace", name, timezone })}
          className="btn btn-primary btn-sm"
        >
          {saving ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />} Save workspace
        </button>
      }
    >
      <div className="space-y-4">
        <Notice message={message} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Workspace name">
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} disabled={!isAdmin} />
          </Field>
          <Field label="Timezone" hint="Used for sweep cadence and deadline calculations.">
            <select className="select" value={timezone} onChange={(e) => setTimezone(e.target.value)} disabled={!isAdmin}>
              <option value="America/New_York">Eastern — America/New_York</option>
              <option value="America/Chicago">Central — America/Chicago</option>
            </select>
          </Field>
        </div>
        <div className="border-t border-line pt-3">
          <p className="label">Exports</p>
          <p className="text-[10px] text-mist">CSV downloads are generated per request and never cached.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <a href="/api/export?type=leads" className="btn btn-sm"><Download size={12} /> Opportunities CSV</a>
            <a href="/api/export?type=applications" className="btn btn-sm"><Download size={12} /> Applications CSV</a>
          </div>
        </div>
      </div>
    </SectionCard>
  );
}

/* ---------------------------------------------------------------- vendor */

type ProfileField = { key: keyof VendorProfile; label: string; placeholder?: string; hint?: string };

const BUSINESS_FIELDS: ProfileField[] = [
  { key: "businessName", label: "Business name" },
  { key: "category", label: "Category", placeholder: "Ceramics, jewelry, produce…" },
  { key: "website", label: "Website" },
  { key: "social", label: "Social handle" },
  { key: "priorMarkets", label: "Prior markets" },
];

const CONTACT_FIELDS: ProfileField[] = [
  { key: "contactName", label: "Primary contact" },
  { key: "email", label: "Contact email" },
  { key: "phone", label: "Phone" },
  { key: "address", label: "Street address" },
  { key: "city", label: "City" },
  { key: "state", label: "State" },
];

const COMPLIANCE_FIELDS: ProfileField[] = [
  { key: "booth", label: "Booth setup", placeholder: "10x10 tent, 2 tables, power" },
  { key: "insurance", label: "Insurance" },
  { key: "license", label: "License / tax certificate" },
  { key: "ein", label: "EIN" },
];

function ProfileGrid({
  fields,
  form,
  set,
}: {
  fields: ProfileField[];
  form: VendorProfile;
  set: (key: keyof VendorProfile, value: string) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {fields.map((field) => (
        <Field key={field.key} label={field.label} hint={field.hint}>
          {field.key === "state" ? (
            <select className="select" value={form.state} onChange={(e) => set("state", e.target.value)}>
              <option value="">Select a state</option>
              <option value="GA">Georgia</option>
              <option value="FL">Florida</option>
            </select>
          ) : (
            <input
              className="input"
              value={String(form[field.key] ?? "")}
              placeholder={field.placeholder}
              onChange={(e) => set(field.key, e.target.value)}
            />
          )}
        </Field>
      ))}
    </div>
  );
}

function VendorTab({ profile }: { profile: VendorProfile }) {
  const [form, setForm] = useState<VendorProfile>(profile);
  const { saving, message, save } = useSave();
  const set = (key: keyof VendorProfile, value: string | boolean) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  return (
    <SectionCard
      title="Vendor profile"
      description="Used to build every application packet. Organizers see exactly what is here."
      footer={
        <button
          type="button"
          disabled={saving}
          onClick={() => save("/api/settings", { section: "vendor", ...form })}
          className="btn btn-primary btn-sm"
        >
          {saving ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />} Save profile
        </button>
      }
    >
      <div className="space-y-5">
        <Notice message={message} />

        <div className="space-y-2.5">
          <p className="eyebrow">Business</p>
          <ProfileGrid fields={BUSINESS_FIELDS} form={form} set={set} />
          <Field label="Products" hint="What you sell, price range, and anything organizers should know.">
            <textarea
              className="textarea"
              value={form.products ?? ""}
              onChange={(e) => set("products", e.target.value)}
              maxLength={2500}
            />
          </Field>
          <Field label="Pitch" hint="2–4 sentences you would want an organizer to read.">
            <textarea
              className="textarea"
              value={form.pitch ?? ""}
              onChange={(e) => set("pitch", e.target.value)}
              maxLength={2500}
            />
          </Field>
        </div>

        <div className="space-y-2.5">
          <p className="eyebrow">Contact</p>
          <ProfileGrid fields={CONTACT_FIELDS} form={form} set={set} />
        </div>

        <div className="space-y-2.5">
          <p className="eyebrow">Booth &amp; compliance</p>
          <ProfileGrid fields={COMPLIANCE_FIELDS} form={form} set={set} />
          <label className="flex items-center gap-2 text-[11.5px] text-mist">
            <input
              type="checkbox"
              checked={Boolean(form.power)}
              onChange={(e) => set("power", e.target.checked)}
              className="h-3.5 w-3.5 accent-[#ccf75e]"
            />
            We need electrical access at our booth
          </label>
        </div>
      </div>
    </SectionCard>
  );
}

/* ---------------------------------------------------------------- autopilot */

function Toggle({
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className={`flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-line bg-[#090e12] px-3.5 py-3 ${disabled ? "opacity-60" : ""}`}>
      <span>
        <span className="block text-[12px] font-medium">{label}</span>
        <span className="mt-0.5 block text-[10.5px] leading-relaxed text-mist">{hint}</span>
      </span>
      <span className="relative mt-0.5 shrink-0">
        <input
          type="checkbox"
          className="peer sr-only"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="block h-5 w-9 rounded-full bg-[#23313c] transition-colors peer-checked:bg-signal" />
        <span className="absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-[#0a0f14] transition-transform peer-checked:translate-x-4 peer-checked:bg-[#0d130a]" />
      </span>
    </label>
  );
}

function AutopilotTab({ settings, isAdmin }: { settings: WorkspaceSettings; isAdmin: boolean }) {
  const [form, setForm] = useState(settings);
  const { saving, message, save } = useSave();

  const updateAuto = <K extends keyof WorkspaceSettings["autopilot"]>(key: K, value: WorkspaceSettings["autopilot"][K]) =>
    setForm((prev) => ({ ...prev, autopilot: { ...prev.autopilot, [key]: value } }));

  return (
    <SectionCard
      title="Autopilot"
      description="Controls how the fleet schedules and screens its own work."
      footer={
        <button
          type="button"
          disabled={saving || !isAdmin}
          onClick={() =>
            save("/api/settings", {
              section: "autopilot",
              autopilot: form.autopilot,
              alerts: form.alerts,
              scan: form.scan,
            })
          }
          className="btn btn-primary btn-sm"
        >
          {saving ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />} Save automation
        </button>
      }
    >
      <div className="space-y-2.5">
        <Notice message={message} />
        <Toggle
          label="Autopilot sweeps"
          hint="When on, scheduled calls to /api/cron/scan will sweep counties for this workspace."
          checked={form.autopilot.enabled}
          onChange={(v) => updateAuto("enabled", v)}
          disabled={!isAdmin}
        />
        <Toggle
          label="Deadline alert emails"
          hint="Send a digest of application deadlines before they close. Requires a connected email provider."
          checked={form.alerts.enabled}
          onChange={(v) => setForm((prev) => ({ ...prev, alerts: { ...prev.alerts, enabled: v } }))}
          disabled={!isAdmin}
        />
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Cadence" hint="Applies to scheduled sweeps.">
            <select
              className="select"
              value={form.autopilot.cadence}
              onChange={(e) => updateAuto("cadence", e.target.value as WorkspaceSettings["autopilot"]["cadence"])}
              disabled={!isAdmin}
            >
              <option value="hourly">Every hour</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </select>
          </Field>
          <Field label={`Minimum relevance · ${form.autopilot.minRelevance}`} hint="Leads below this score are screened out.">
            <input
              type="range"
              min={20}
              max={95}
              step={5}
              value={form.autopilot.minRelevance}
              onChange={(e) => updateAuto("minRelevance", Number(e.target.value))}
              className="w-full accent-[#ccf75e]"
              disabled={!isAdmin}
            />
          </Field>
          <Field label="Alert lead time (days)" hint="How far ahead deadline digests run.">
            <input
              type="number"
              min={1}
              max={30}
              className="input"
              value={form.alerts.daysBefore}
              onChange={(e) => {
                const days = Number(e.target.value);
                if (!Number.isFinite(days)) return;
                setForm((prev) => ({
                  ...prev,
                  alerts: { ...prev.alerts, daysBefore: Math.max(1, Math.min(30, Math.round(days))) },
                }));
              }}
              disabled={!isAdmin}
            />
          </Field>
        </div>
        <div>
          <span className="label">States in the watch grid</span>
          <div className="flex gap-2">
            {(["GA", "FL"] as const).map((state) => {
              const on = form.scan.states.includes(state);
              return (
                <button
                  key={state}
                  type="button"
                  disabled={!isAdmin}
                  onClick={() => {
                    const next = on
                      ? form.scan.states.filter((s) => s !== state)
                      : [...form.scan.states, state];
                    if (next.length) setForm((prev) => ({ ...prev, scan: { ...prev.scan, states: next } }));
                  }}
                  className={`btn btn-sm ${on ? "border-signal/40 text-signal" : "text-mist"}`}
                >
                  {state === "GA" ? "Georgia" : "Florida"} {on ? "on" : "off"}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </SectionCard>
  );
}

/* ---------------------------------------------------------------- team */

function TeamTab({
  members,
  invites,
  isAdmin,
  plan,
}: {
  members: Member[];
  invites: Invite[];
  isAdmin: boolean;
  plan: string;
}) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("member");
  const [inviteLink, setInviteLink] = useState("");
  const { saving, message, save } = useSave();
  const router = useRouter();
  const planLabel = PLAN_LIMITS[plan as keyof typeof PLAN_LIMITS]?.label ?? plan;

  const invite = async () => {
    const data = await save("/api/team", { email, role }, "POST");
    if (data) {
      setInviteLink(String(data.joinUrl ?? ""));
      setEmail("");
    }
  };

  const remove = async (id: string) => {
    setInviteLink("");
    const res = await fetch(`/api/team?userId=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) router.refresh();
  };

  return (
    <div className="space-y-4">
      <SectionCard title="Team" description={`${members.length} member${members.length === 1 ? "" : "s"} on the ${planLabel} plan.`}>
        <div className="space-y-2">
          {members.map((member) => (
            <div key={member.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-[#090e12] px-3 py-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#1a2732] text-[10px] font-bold">
                {member.name.slice(0, 2).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12px] font-medium">{member.name}</p>
                <p className="truncate text-[10px] text-mist">{member.email}</p>
              </div>
              <Badge tone={member.role === "owner" ? "signal" : "neutral"}>{member.role}</Badge>
              {isAdmin && member.role !== "owner" && (
                <button type="button" onClick={() => remove(member.id)} className="btn btn-ghost btn-sm text-rose" title="Remove member">
                  <Trash2 size={12} />
                </button>
              )}
            </div>
          ))}
          {invites.map((invite) => (
            <div key={invite.id} className="flex items-center gap-3 rounded-xl border border-dashed border-line px-3 py-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-full border border-line text-[10px] text-mist">
                <UserPlus size={12} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[11.5px]">{invite.email}</p>
                <p className="text-[10px] text-mist">Invited {relativeTime(invite.created_at)} · {invite.role}</p>
              </div>
              <Badge tone="amber">pending</Badge>
            </div>
          ))}
        </div>

        {isAdmin && (
          <div className="mt-4 rounded-xl border border-line bg-[#090e12] p-3">
            <p className="text-[11.5px] font-medium">Invite a teammate</p>
            <p className="mt-0.5 text-[10px] text-mist">
              Existing accounts are added immediately. New accounts claim the invite when they
              sign up with this email.
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <input
                className="input min-w-[180px] flex-1"
                type="email"
                placeholder="teammate@studio.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <select className="select !w-auto" value={role} onChange={(e) => setRole(e.target.value)}>
                <option value="member">Member</option>
                <option value="admin">Admin</option>
              </select>
              <button type="button" onClick={invite} disabled={saving || !email} className="btn btn-primary btn-sm">
                {saving ? <Loader2 size={12} className="animate-spin" /> : <Users size={12} />} Add
              </button>
            </div>
            <Notice message={message} />
            {inviteLink && (
              <div className="mt-2 flex items-center gap-2 rounded-lg border border-signal/25 bg-signal/[0.06] p-2">
                <code className="min-w-0 flex-1 truncate font-mono text-[10px] text-signal">{inviteLink}</code>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => navigator.clipboard.writeText(`${window.location.origin}${inviteLink}`)}
                >
                  <Copy size={11} /> Copy
                </button>
              </div>
            )}
          </div>
        )}
      </SectionCard>
    </div>
  );
}

/* ---------------------------------------------------------------- api */

function ApiTab({ keys, isAdmin }: { keys: ApiKey[]; isAdmin: boolean }) {
  const [name, setName] = useState("");
  const [token, setToken] = useState("");
  const { saving, message, save } = useSave();
  const router = useRouter();

  const create = async () => {
    const data = await save("/api/keys", { name }, "POST");
    if (data) {
      setToken(String(data.token ?? ""));
      setName("");
    }
  };

  const revoke = async (id: string) => {
    const res = await fetch(`/api/keys?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) router.refresh();
  };

  return (
    <div className="space-y-4">
      <SectionCard
        title="API keys"
        description="Read-only access to your verified opportunity feed. Keys are hashed at rest and shown once."
      >
        <div className="space-y-2">
          {keys.length === 0 && <p className="text-[11.5px] text-mist">No keys yet.</p>}
          {keys.map((key) => (
            <div key={key.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-[#090e12] px-3 py-2.5">
              <KeyRound size={13} className={key.revoked_at ? "text-mist-dim" : "text-signal"} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[11.5px] font-medium">{key.name}</p>
                <p className="font-mono text-[10px] text-mist">
                  {key.prefix}••••  · created {formatDate(key.created_at)} · last used {key.last_used_at ? relativeTime(key.last_used_at) : "never"}
                </p>
              </div>
              {key.revoked_at ? (
                <Badge tone="rose">revoked</Badge>
              ) : (
                isAdmin && (
                  <button type="button" onClick={() => revoke(key.id)} className="btn btn-sm text-rose">
                    Revoke
                  </button>
                )
              )}
            </div>
          ))}
        </div>

        {isAdmin && (
          <div className="mt-4 flex flex-wrap gap-2">
            <input
              className="input min-w-[180px] flex-1"
              placeholder="Key name (e.g. production sync)"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <button type="button" onClick={create} disabled={saving || name.length < 2} className="btn btn-primary btn-sm">
              {saving ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />} Create key
            </button>
          </div>
        )}
        <Notice message={message} />
        {token && (
          <div className="mt-3 rounded-lg border border-signal/30 bg-signal/[0.06] p-3">
            <p className="text-[10.5px] text-signal">Copy this key now — it will not be shown again.</p>
            <div className="mt-1.5 flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate font-mono text-[10.5px] text-paper">{token}</code>
              <button type="button" className="btn btn-sm" onClick={() => navigator.clipboard.writeText(token)}>
                <Copy size={11} /> Copy
              </button>
            </div>
          </div>
        )}
      </SectionCard>

      <SectionCard title="Feed endpoint" description="GET /api/v1/opportunities — scoped to this workspace.">
        <pre className="overflow-x-auto rounded-lg border border-line bg-[#070b0e] p-3 font-mono text-[10px] leading-relaxed text-mist">
{`curl "https://your-domain/api/v1/opportunities?state=GA&perPage=50" \\
  -H "Authorization: Bearer vs_live_…"

{
  "ok": true,
  "meta": { "total": 106, "page": 1, "perPage": 50, "coverage": "Georgia + Florida" },
  "data": [{ "title": "…", "county": "Fulton", "verified": 1, "fee": "$45" }]
}`}
        </pre>
        <p className="mt-2 text-[10px] text-mist-dim">Rate limit: 120 requests per minute per key/IP pair. Keys can be revoked instantly.</p>
      </SectionCard>
    </div>
  );
}

/* ---------------------------------------------------------------- billing */

function BillingTab({ plan, usage, isAdmin }: { plan: string; usage: { scans: number; seats: number }; isAdmin: boolean }) {
  const current = PLAN_LIMITS[plan as keyof typeof PLAN_LIMITS] ?? PLAN_LIMITS.scout;
  const { saving, message, save } = useSave();
  const router = useRouter();

  return (
    <div className="space-y-4">
      <SectionCard title="Plan & usage" description="Launch access includes plan switching without a card. Team and sweep limits are enforced immediately.">
        <Notice message={message} />
        <div className="grid gap-2 sm:grid-cols-3">
          {Object.entries(PLAN_LIMITS).map(([key, tier]) => {
            const active = key === plan;
            return (
              <div key={key} className={`rounded-xl border p-3 ${active ? "border-signal/40 bg-signal/[0.04]" : "border-line bg-[#090e12]"}`}>
                <div className="flex items-center justify-between">
                  <span className="text-[11.5px] font-semibold">{tier.label}</span>
                  {active && <Badge tone="signal">current</Badge>}
                </div>
                <p className="mt-2 font-mono text-[22px] leading-none">${tier.price}<span className="font-sans text-[10px] text-mist">/mo</span></p>
                <p className="mt-1.5 text-[10px] text-mist">{tier.seats} seats · {tier.scansPerMonth.toLocaleString()} sweeps</p>
                {!active && (
                  <button
                    type="button"
                    disabled={saving || !isAdmin}
                    onClick={async () => {
                      const ok = await save("/api/settings", { section: "plan", plan: key });
                      if (ok) router.refresh();
                    }}
                    className="btn btn-sm mt-2 w-full"
                  >
                    Switch to {tier.label}
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <div className="flex items-center justify-between text-[11px]"><span className="text-mist">Sweeps this month</span><span className="font-mono">{usage.scans} / {current.scansPerMonth}</span></div>
            <div className="mt-1.5"><Progress value={usage.scans} max={current.scansPerMonth} /></div>
          </div>
          <div>
            <div className="flex items-center justify-between text-[11px]"><span className="text-mist">Seats used</span><span className="font-mono">{usage.seats} / {current.seats}</span></div>
            <div className="mt-1.5"><Progress value={usage.seats} max={current.seats} tone="cyan" /></div>
          </div>
        </div>
      </SectionCard>
      <div className="card p-4 text-[10.5px] leading-relaxed text-mist">
        <p className="font-medium text-paper">Payments</p>
        <p className="mt-1">
          No card is collected in this workspace yet. Before charging, connect a payment
          provider (Stripe is the drop-in for subscriptions) and set prices in your account.
          Vendor application fees are paid directly to organizers — VendorScout never charges
          your card for a market.
        </p>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- security */

function SecurityTab({
  sessions,
  currentSessionId,
  email,
}: {
  sessions: Session[];
  currentSessionId: string | null;
  email: string;
}) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const { saving, message, save } = useSave();
  const router = useRouter();

  const revoke = async (id: string) => {
    const res = await fetch("/api/security", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "revoke", sessionId: id }),
    });
    if (res.ok) router.refresh();
  };

  const revokeOthers = async () => {
    const res = await fetch("/api/security", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "revoke_others" }),
    });
    if (res.ok) {
      router.refresh();
    }
  };

  return (
    <div className="space-y-4">
      <SectionCard
        title="Password"
        description={`Signed in as ${email}. Changing your password signs out every other device.`}
        footer={
          <button
            type="button"
            disabled={saving || newPassword.length < 10}
            onClick={() =>
              save("/api/security", { action: "change_password", currentPassword, newPassword }, "POST").then(
                (data) => {
                  if (data) {
                    setCurrentPassword("");
                    setNewPassword("");
                  }
                },
              )
            }
            className="btn btn-primary btn-sm"
          >
            {saving ? <Loader2 size={12} className="animate-spin" /> : <Lock size={12} />} Update password
          </button>
        }
      >
        <div className="space-y-3">
          <Notice message={message} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Current password">
              <input type="password" className="input" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} autoComplete="current-password" />
            </Field>
            <Field label="New password" hint="At least 10 characters, with a letter and a number.">
              <input type="password" className="input" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" />
            </Field>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title="Active sessions"
        description="HttpOnly session tokens, 30-day expiry. Revoke anything you do not recognise."
        footer={
          <button type="button" onClick={revokeOthers} className="btn btn-sm text-rose">
            Sign out other devices
          </button>
        }
      >
        <div className="space-y-2">
          {sessions.map((session) => (
            <div key={session.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-[#090e12] px-3 py-2.5">
              <ShieldCheck size={13} className={session.id === currentSessionId ? "text-signal" : "text-mist"} />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium">
                  {session.ip || "local"} {session.id === currentSessionId && <span className="text-signal">· this device</span>}
                </p>
                <p className="truncate text-[10px] text-mist">
                  Started {relativeTime(session.created_at)} · expires {formatDate(session.expires_at)}
                </p>
              </div>
              {session.id !== currentSessionId && (
                <button type="button" onClick={() => revoke(session.id)} className="btn btn-sm text-rose">
                  <X size={11} /> Revoke
                </button>
              )}
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  );
}

/* ---------------------------------------------------------------- audit */

function AuditTab({ audit }: { audit: AuditEntry[] }) {
  return (
    <SectionCard title="Audit log" description="Every security-relevant action in this workspace, newest first.">
      <div className="max-h-[560px] overflow-y-auto">
        <table className="table-x">
          <thead>
            <tr><th>When</th><th>Who</th><th>Action</th><th>Detail</th><th>IP</th></tr>
          </thead>
          <tbody>
            {audit.map((entry) => (
              <tr key={entry.id}>
                <td className="whitespace-nowrap text-[10px] text-mist">{relativeTime(entry.created_at)}</td>
                <td className="whitespace-nowrap text-[11px]">{entry.user_name ?? "scheduler"}</td>
                <td className="whitespace-nowrap"><span className="chip font-mono text-[10px]">{entry.action}</span></td>
                <td className="max-w-[240px] truncate text-[10.5px] text-mist">{entry.detail || "—"}</td>
                <td className="whitespace-nowrap font-mono text-[10px] text-mist-dim">{entry.ip ?? "—"}</td>
              </tr>
            ))}
            {audit.length === 0 && (
              <tr><td colSpan={5} className="py-6 text-center text-[11px] text-mist">No activity logged yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </SectionCard>
  );
}
