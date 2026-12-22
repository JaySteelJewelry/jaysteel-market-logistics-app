import "server-only";
import { first, now, run } from "./db";
import { audit, randomId } from "./auth";
import { sendEmail } from "./mail";
import type { Application, Opportunity, VendorProfile } from "./types";

export interface Packet {
  subject: string;
  body: string;
  recipient: string;
  channel: "email" | "portal" | "mail";
  mailto: string | null;
  profileComplete: number;
}

function pct(profile: VendorProfile | null): number {
  if (!profile) return 0;
  const keys: (keyof VendorProfile)[] = [
    "businessName",
    "contactName",
    "email",
    "phone",
    "category",
    "products",
    "booth",
    "insurance",
    "pitch",
  ];
  const filled = keys.filter((k) => String(profile[k] ?? "").trim().length > 1).length;
  return Math.round((filled / keys.length) * 100);
}

export function buildPacket(
  profile: VendorProfile | null,
  event: Opportunity,
): Packet {
  const p = profile ?? ({} as VendorProfile);
  const business = p.businessName || "My business";
  const dateLine = event.event_date
    ? ` on ${event.event_date}${event.end_date ? `–${event.end_date}` : ""}`
    : "";
  const recipient = (event.email || "").trim();
  const subject = `Vendor application — ${business} — ${event.title}`;

  const lines = [
    `Hello${event.org ? ` ${event.org} team` : ""},`,
    "",
    `I would like to apply for a vendor space at ${event.title}${dateLine}${
      event.city ? ` in ${event.city}, ${event.state}` : ""
    }.`,
    "",
    "BUSINESS",
    `Business: ${business}`,
    p.category ? `Category: ${p.category}` : "",
    p.products ? `Products: ${p.products}` : "",
    p.website ? `Website: ${p.website}` : "",
    p.social ? `Social: ${p.social}` : "",
    p.license ? `License / tax certificate: ${p.license}` : "",
    p.ein ? `EIN: ${p.ein}` : "",
    "",
    "CONTACT",
    `Name: ${p.contactName || ""}`,
    `Email: ${p.email || ""}`,
    `Phone: ${p.phone || ""}`,
    p.address ? `Address: ${p.address}, ${p.city}, ${p.state}` : "",
    "",
    "BOOTH",
    p.booth ? `Space needs: ${p.booth}` : "",
    p.power ? "Electrical: yes, we need one standard outlet." : "",
    p.insurance ? `Insurance: ${p.insurance}` : "",
    "",
    "ABOUT",
    p.pitch || "",
    p.priorMarkets ? `Markets we have sold at: ${p.priorMarkets}` : "",
    "",
    event.fee ? `Please confirm the vendor fee (listed as ${event.fee}) and payment instructions.` : "",
    event.deadline ? `I understand applications are due ${event.deadline}.` : "",
    "",
    "Happy to send any additional documentation you need. Thank you for organizing — we would love to be part of this market.",
    "",
    `${p.contactName || business}`,
    business,
    p.phone || "",
    p.email || "",
  ].filter((line, i, arr) => !(line === "" && arr[i - 1] === ""));

  const body = lines.join("\n");
  const channel: Packet["channel"] = recipient
    ? "email"
    : event.registration_url
      ? "portal"
      : "mail";
  const mailto = recipient
    ? `mailto:${recipient}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
    : null;

  return { subject, body, recipient, channel, mailto, profileComplete: pct(profile) };
}

export async function submitApplication(input: {
  workspaceId: string;
  userId: string;
  eventId: string;
  profile: VendorProfile | null;
  mode: "draft" | "send";
}): Promise<{
  application: Application;
  packet: Packet;
  sent: boolean;
  message: string;
}> {
  const event = await first<Opportunity>(
    "SELECT * FROM opportunities WHERE workspace_id = ? AND id = ?",
    [input.workspaceId, input.eventId],
  );
  if (!event) throw new Error("Opportunity not found");
  const packet = buildPacket(input.profile, event);
  const id = randomId("app");

  let sent = false;
  let message = "";
  if (input.mode === "send") {
    if (packet.channel === "email" && packet.recipient) {
      const result = await sendEmail({ to: packet.recipient, subject: packet.subject, body: packet.body });
      sent = result.sent;
      message = result.sent
        ? `Application sent to ${packet.recipient}.`
        : `${result.reason} Packet is ready — open it in your email app to send.`;
    } else {
      message = packet.channel === "portal"
        ? "Application packet ready. The organizer takes applications on their portal — open it and paste your packet."
        : "Packet ready. Add an organizer email or registration link to file it automatically.";
    }
  } else {
    message = "Draft saved without contacting the organizer.";
  }

  const status = sent ? "submitted" : "ready";
  const stamp = now();
  await run(
    `INSERT INTO applications (id, workspace_id, event_id, status, channel, recipient, subject, body, fee, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, input.workspaceId, event.id, status, packet.channel, packet.recipient, packet.subject, packet.body, event.fee, stamp, stamp],
  );

  await run(
    `UPDATE opportunities SET status = 'applied', applied_at = ?, updated_at = ? WHERE id = ? AND workspace_id = ?`,
    [stamp, stamp, event.id, input.workspaceId],
  );

  await audit(
    input.workspaceId,
    input.userId,
    sent ? "application.sent" : "application.prepared",
    `${event.title} · ${packet.recipient || packet.channel}`,
  );

  return {
    application: {
      id,
      workspace_id: input.workspaceId,
      event_id: event.id,
      status: status as Application["status"],
      channel: packet.channel,
      recipient: packet.recipient,
      subject: packet.subject,
      body: packet.body,
      fee: event.fee,
      created_at: stamp,
      updated_at: stamp,
    },
    packet,
    sent,
    message,
  };
}
