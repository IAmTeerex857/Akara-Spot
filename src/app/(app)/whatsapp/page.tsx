import type { Metadata } from "next";
import { WhatsApp } from "./view";

export const metadata: Metadata = { title: "WhatsApp", description: "Orders sent on WhatsApp, waiting to be checked." };
// Whether the number is connected can change without a new release of the page.
export const dynamic = "force-dynamic";
export default function Page() {
  return <WhatsApp connected={Boolean(process.env.WHATSAPP_APP_SECRET && process.env.WHATSAPP_PHONE_NUMBER_ID)} />;
}
