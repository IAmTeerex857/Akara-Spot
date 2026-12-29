import type { Metadata } from "next";
import { AuthFrame } from "@/components/auth-frame";
import { SetPasswordForm } from "./form";

export const metadata: Metadata = { title: "Choose a password", description: "Choose the password for your Akara Spot login." };

export default function Page() {
  return <AuthFrame title="Choose a password" note="At least 8 characters. You will be signed in right after"><SetPasswordForm /></AuthFrame>;
}
