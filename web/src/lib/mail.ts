import "server-only";

export function mailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.VENDORSCOUT_FROM_EMAIL);
}

/** Sends plain-text mail through Resend. Never throws. */
export async function sendEmail(input: {
  to: string;
  subject: string;
  body: string;
}): Promise<{ sent: boolean; reason?: string }> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.VENDORSCOUT_FROM_EMAIL;
  if (!key || !from) {
    return { sent: false, reason: "Email delivery is not connected (no RESEND_API_KEY)." };
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ from, to: [input.to], subject: input.subject, text: input.body }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      const detail = await res.text();
      return {
        sent: false,
        reason: `Email provider rejected the message (${res.status}): ${detail.slice(0, 160)}`,
      };
    }
    return { sent: true };
  } catch (err) {
    return { sent: false, reason: err instanceof Error ? err.message : "Email failed" };
  }
}
