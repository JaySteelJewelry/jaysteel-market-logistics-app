import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { AuthForm } from "@/components/auth-form";
import { AuthShell } from "@/components/auth-shell";
import { DemoButton } from "@/components/demo-button";
import { getAuth } from "@/lib/auth";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reset?: string }>;
}) {
  const auth = await getAuth();
  if (auth) redirect("/app");
  const params = await searchParams;

  return (
    <AuthShell
      title="Welcome back."
      subtitle="Sign in to your workspace to review the feed, run a sweep, or file applications."
    >
      {params.reset === "1" && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-signal/25 bg-signal/[0.06] px-3 py-2.5 text-[11.5px] text-signal">
          <CheckCircle2 size={14} className="mt-0.5 shrink-0" />
          Password updated. Sign in with your new password.
        </div>
      )}
      <AuthForm mode="login" />
      <div className="my-5 flex items-center gap-3 text-[10px] uppercase tracking-[0.14em] text-mist-dim">
        <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
      </div>
      <DemoButton className="btn w-full justify-center" label="Open the demo workspace" />
      <p className="mt-3 text-center text-[10.5px] leading-relaxed text-mist-dim">
        The demo is read-mostly sample data. Applications there are simulated and never
        contact a real organizer.
      </p>
    </AuthShell>
  );
}
