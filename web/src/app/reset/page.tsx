import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";
import { ResetForm } from "@/components/password-reset-forms";

export const metadata: Metadata = { title: "Set a new password" };

export default async function ResetPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token.slice(0, 200) : "";

  return (
    <AuthShell
      title="Set a new password."
      subtitle="This link can be used once and expires 60 minutes after it was requested."
    >
      {token ? (
        <ResetForm token={token} />
      ) : (
        <div className="space-y-4 text-[12px] leading-relaxed text-mist">
          <p>This reset link is missing its token.</p>
          <Link href="/forgot" className="btn w-full justify-center">Request a new link</Link>
        </div>
      )}
    </AuthShell>
  );
}
