import { apiAuth, audit } from "@/lib/auth";
import { all } from "@/lib/db";
import { fail, csvEscape } from "@/lib/http";
import type { Opportunity } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await apiAuth();
  if (!auth) return fail("Sign in first.", 401);
  const type = new URL(request.url).searchParams.get("type") ?? "leads";

  if (type === "applications") {
    const rows = await all<{
      created_at: string;
      status: string;
      channel: string;
      recipient: string;
      subject: string;
      event_title: string;
      event_date: string;
      fee: string;
    }>(
      `SELECT ap.created_at, ap.status, ap.channel, ap.recipient, ap.subject,
              COALESCE(e.title,'') AS event_title, COALESCE(e.event_date,'') AS event_date, ap.fee
         FROM applications ap LEFT JOIN opportunities e ON e.id = ap.event_id
        WHERE ap.workspace_id = ? ORDER BY ap.created_at DESC`,
      [auth.workspace.id],
    );
    const csv = [
      ["created", "status", "channel", "recipient", "opportunity", "event_date", "fee", "subject"].join(","),
      ...rows.map((r) =>
        [r.created_at, r.status, r.channel, r.recipient, r.event_title, r.event_date, r.fee, r.subject]
          .map(csvEscape)
          .join(","),
      ),
    ].join("\n");
    await audit(auth.workspace.id, auth.user.id, "data.exported", "applications.csv");
    return new Response(csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": 'attachment; filename="vendorscout-applications.csv"',
        "cache-control": "no-store",
      },
    });
  }

  const rows = await all<Opportunity>(
    "SELECT * FROM opportunities WHERE workspace_id = ? ORDER BY event_date ASC, relevance DESC",
    [auth.workspace.id],
  );
  const header = [
    "title", "organizer", "state", "county", "city", "date", "end_date", "category",
    "fee", "deadline", "verified", "relevance", "status", "organizer_email",
    "registration_url", "url", "source", "discovered_at",
  ];
  const csv = [
    header.join(","),
    ...rows.map((r) =>
      [
        r.title, r.org, r.state, r.county, r.city, r.event_date, r.end_date, r.category,
        r.fee, r.deadline, r.verified ? "verified" : "unverified", r.relevance, r.status,
        r.email, r.registration_url, r.url, r.source, r.discovered_at,
      ]
        .map(csvEscape)
        .join(","),
    ),
  ].join("\n");
  await audit(auth.workspace.id, auth.user.id, "data.exported", "opportunities.csv");
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="vendorscout-opportunities.csv"',
      "cache-control": "no-store",
    },
  });
}
