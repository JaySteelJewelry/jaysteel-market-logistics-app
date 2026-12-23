import "server-only";
import { all, first, now, run } from "./db";

export interface WorkspaceSource {
  id: string;
  name: string;
  url: string;
  kind: string;
  state: string | null;
  active: number;
  checks: number;
  items_found: number;
  last_status: string | null;
  last_checked_at: string | null;
}

/**
 * Effective source state for one workspace: its own override row wins over the
 * shared registry defaults. Parks, probation counters and re-trials are all
 * per-workspace, so one tenant's dry sweep cannot switch a source off for
 * everyone else.
 */
export const SOURCE_COLUMNS = `
  s.id, s.name, s.url, s.kind, s.state,
  COALESCE(o.active, s.active) AS active,
  COALESCE(o.checks, s.checks) AS checks,
  COALESCE(o.items_found, s.items_found) AS items_found,
  COALESCE(o.last_status, s.last_status) AS last_status,
  COALESCE(o.last_checked_at, s.last_checked_at) AS last_checked_at`;

export const SOURCE_FROM = `
  FROM sources s
  LEFT JOIN source_overrides o ON o.source_id = s.id AND o.workspace_id = ?`;

export async function workspaceSources(workspaceId: string): Promise<WorkspaceSource[]> {
  return all<WorkspaceSource>(
    `SELECT ${SOURCE_COLUMNS} ${SOURCE_FROM} ORDER BY items_found DESC, checks DESC, s.name`,
    [workspaceId],
  );
}

export async function sourceState(
  workspaceId: string,
  sourceId: string,
): Promise<WorkspaceSource | null> {
  return first<WorkspaceSource>(
    `SELECT ${SOURCE_COLUMNS} ${SOURCE_FROM} WHERE s.id = ?`,
    [workspaceId, sourceId],
  );
}

export interface SourcePatch {
  active?: number;
  checks?: number;
  last_status?: string;
}

/**
 * Apply a patch in one statement. A field left `undefined` keeps its current
 * value (on insert, the registry default), so there is no read-modify-write
 * window in which two overlapping sweeps can clobber each other's counters.
 * A field cannot be cleared to NULL with this helper; no caller needs that.
 */
export async function setSourceState(
  workspaceId: string,
  sourceId: string,
  patch: SourcePatch,
): Promise<void> {
  const active = patch.active ?? null;
  const checks = patch.checks ?? null;
  const status = patch.last_status ?? null;
  await run(
    `INSERT INTO source_overrides
       (workspace_id, source_id, active, checks, items_found, last_status, updated_at)
     SELECT ?, s.id, COALESCE(?, s.active), COALESCE(?, s.checks), s.items_found,
            COALESCE(?, s.last_status), ?
       FROM sources s WHERE s.id = ?
     ON CONFLICT(workspace_id, source_id) DO UPDATE SET
       active = COALESCE(?, source_overrides.active),
       checks = COALESCE(?, source_overrides.checks),
       last_status = COALESCE(?, source_overrides.last_status),
       updated_at = excluded.updated_at`,
    [workspaceId, active, checks, status, now(), sourceId, active, checks, status],
  );
}

/**
 * Record one visit to a source in one statement: a status plus counter deltas,
 * so parallel work in the same workspace cannot lose an increment.
 */
export async function recordSourceSweep(
  workspaceId: string,
  sourceId: string,
  input: { status: string; checks?: number; leads?: number },
): Promise<void> {
  const deltaChecks = input.checks ?? 0;
  const deltaLeads = input.leads ?? 0;
  const at = now();
  await run(
    `INSERT INTO source_overrides
       (workspace_id, source_id, active, checks, items_found, last_status, last_checked_at, updated_at)
     SELECT ?, s.id, s.active, s.checks + ?, s.items_found + ?, ?, ?, ?
       FROM sources s WHERE s.id = ?
     ON CONFLICT(workspace_id, source_id) DO UPDATE SET
       checks = source_overrides.checks + ?,
       items_found = source_overrides.items_found + ?,
       last_status = excluded.last_status,
       last_checked_at = excluded.last_checked_at,
       updated_at = excluded.updated_at`,
    [workspaceId, deltaChecks, deltaLeads, input.status, at, at, sourceId, deltaChecks, deltaLeads],
  );
}

/**
 * Clear this workspace's parks and hand every parked source a fresh probation
 * window, as a single statement so the reset is all-or-nothing. Other
 * workspaces keep their own verdicts.
 */
export async function resetWorkspaceParks(workspaceId: string): Promise<number> {
  const res = await run(
    `INSERT INTO source_overrides
       (workspace_id, source_id, active, checks, items_found, last_status, last_checked_at, updated_at)
     SELECT ?, s.id, 1, 0, COALESCE(o.items_found, s.items_found), 'reset',
            COALESCE(o.last_checked_at, s.last_checked_at), ?
       FROM sources s
       LEFT JOIN source_overrides o ON o.source_id = s.id AND o.workspace_id = ?
      WHERE COALESCE(o.active, s.active) = 0
     ON CONFLICT(workspace_id, source_id) DO UPDATE SET
       active = 1, checks = 0, last_status = 'reset', updated_at = excluded.updated_at`,
    [workspaceId, now(), workspaceId],
  );
  return res.changes;
}
