import type { Metadata } from "next";
import { AuthShell } from "@/components/auth-shell";
import { ForgotForm } from "@/components/password-reset-forms";

export const metadata: Metadata = { title: "Reset password" };

export default function ForgotPage() {
  return (
    <AuthShell
      title="Reset your password."
      subtitle="Enter your work email and we will send a one-time link that stays valid for 60 minutes."
    >
      <ForgotForm />
    </AuthShell>
  );
}
