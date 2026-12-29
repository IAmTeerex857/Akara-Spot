import type { Metadata } from "next";
import { Settings } from "./view";

export const metadata: Metadata = { title: "Settings", description: "Prices, team logins, your password and backups." };
export default function Page() {
  return <Settings />;
}
