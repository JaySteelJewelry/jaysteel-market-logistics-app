import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { requireAuth } from "@/lib/auth";
import { getUsage } from "@/lib/data";
import { PLAN_LIMITS } from "@/lib/plans";

export const metadata: Metadata = {
  title: { default: "Command center", template: "%s · VendorScout" },
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const auth = await requireAuth();
  const usage = await getUsage(auth.workspace.id);
  const plan = PLAN_LIMITS[auth.workspace.plan] ?? PLAN_LIMITS.scout;

  return (
    <AppShell
      user={{ name: auth.user.name, email: auth.user.email }}
      workspace={{ name: auth.workspace.name, slug: auth.workspace.slug }}
      role={auth.role}
      plan={auth.workspace.plan}
      scansUsed={usage.scans}
      scansLimit={plan.scansPerMonth}
      seatsUsed={usage.seats}
      seatsLimit={plan.seats}
    >
      {children}
    </AppShell>
  );
}
