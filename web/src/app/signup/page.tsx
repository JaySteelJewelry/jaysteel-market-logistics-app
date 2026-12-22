import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { AuthShell } from "@/components/auth-shell";
import { getAuth } from "@/lib/auth";

export const metadata: Metadata = { title: "Create your workspace" };

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string }>;
}) {
  const auth = await getAuth();
  if (auth) redirect("/app");
  const params = await searchParams;
  const email = typeof params.email === "string" ? params.email.slice(0, 254) : "";

  return (
    <AuthShell
      title="Open your command center."
      subtitle="One workspace, every market day in Georgia and Florida. Your county watch grid is seeded the moment you sign up."
    >
      <AuthForm mode="signup" initialEmail={email} />
      <p className="mt-4 text-center text-[10.5px] leading-relaxed text-mist-dim">
        By creating a workspace you agree to confirm market details with each organizer
        before paying fees. VendorScout never pays fees or signs agreements for you.
      </p>
    </AuthShell>
  );
}
