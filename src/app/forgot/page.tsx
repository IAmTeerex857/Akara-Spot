import type { Metadata } from "next";
import { AuthFrame } from "@/components/auth-frame";
import { ForgotForm } from "./form";

export const metadata: Metadata = { title: "Forgot password", description: "Get an email with a link to choose a new password." };

export default function Page() {
  return <AuthFrame title="Forgot password" note="We will email you a link to choose a new one"><ForgotForm /></AuthFrame>;
}
