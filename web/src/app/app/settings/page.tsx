import { SettingsView } from "@/components/settings-view";
import { requireAuth, listSessions } from "@/lib/auth";
import { all, first } from "@/lib/db";
import { DEFAULT_SETTINGS, EMPTY_PROFILE } from "@/lib/defaults";
import {
  getApiKeys,
  getAuditLog,
  getMembers,
  getSettings,
  getUsage,
  getVendorProfile,
} from "@/lib/data";

export const dynamic = "force-dynamic";
export const metadata = { title: "Settings" };

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const auth = await requireAuth();
  const params = await searchParams;
  const [settings, profile, members, keys, sessions, audit, usage, invites, workspaceRow] =
    await Promise.all([
      getSettings(auth.workspace.id),
      getVendorProfile(auth.workspace.id),
      getMembers(auth.workspace.id),
      getApiKeys(auth.workspace.id),
      listSessions(auth.user.id),
      getAuditLog(auth.workspace.id, 60),
      getUsage(auth.workspace.id),
      all<{ id: string; email: string; role: string; created_at: string }>(
        "SELECT id, email, role, created_at FROM invites WHERE workspace_id = ? AND accepted_at IS NULL ORDER BY created_at DESC",
        [auth.workspace.id],
      ),
      first<{ timezone: string }>("SELECT timezone FROM workspaces WHERE id = ?", [
        auth.workspace.id,
      ]),
    ]);

  return (
    <div className="space-y-4">
      <header>
        <p className="eyebrow">Workspace settings</p>
        <h1 className="mt-1.5 text-[26px] font-medium tracking-[-0.03em]">Controls &amp; access</h1>
        <p className="mt-1 text-[12px] text-mist">
          Autonomy, vendor identity, team access, keys and the audit trail for{" "}
          {auth.workspace.name}.
        </p>
      </header>

      <SettingsView
        initialTab={params.tab ?? "workspace"}
        workspace={{
          name: auth.workspace.name,
          plan: auth.workspace.plan,
          timezone: workspaceRow?.timezone ?? "America/New_York",
        }}
        settings={settings ?? DEFAULT_SETTINGS}
        profile={profile ?? { ...EMPTY_PROFILE, businessName: auth.workspace.name }}
        members={members}
        invites={invites}
        keys={keys}
        sessions={sessions}
        audit={audit}
        usage={usage}
        currentSessionId={auth.sessionId}
        role={auth.role}
        email={auth.user.email}
      />
    </div>
  );
}
