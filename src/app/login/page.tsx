import type { Metadata } from "next";
import { AuthFrame } from "@/components/auth-frame";
import { LoginForm } from "./form";

export const metadata: Metadata = { title: "Sign in", description: "Sign in to manage orders, deliveries and money for Akara Spot." };

export default function Page() {
  return <AuthFrame title="Sign in" note="Orders, deliveries and money for Akara Spot"><LoginForm /></AuthFrame>;
}
