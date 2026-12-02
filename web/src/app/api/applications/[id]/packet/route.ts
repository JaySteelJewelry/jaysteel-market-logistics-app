import { apiAuth } from "@/lib/auth";
import { first } from "@/lib/db";
import { fail } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await apiAuth();
  if (!auth) return fail("Sign in first.", 401);
  const { id } = await params;
  const app = await first<{
    subject: string;
    body: string;
    recipient: string;
    created_at: string;
  }>(
    "SELECT subject, body, recipient, created_at FROM applications WHERE id = ? AND workspace_id = ?",
    [id, auth.workspace.id],
  );
  if (!app) return fail("Application not found.", 404);

  const header = [
    app.subject,
    `Prepared ${app.created_at.slice(0, 10)} · ${auth.workspace.name}`,
    app.recipient ? `To: ${app.recipient}` : "Submit through the organizer's portal",
    "".padEnd(64, "-"),
    "",
  ].join("\n");

  return new Response(header + app.body, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "content-disposition": `attachment; filename="vendor-application-${id}.txt"`,
      "cache-control": "no-store",
    },
  });
}
