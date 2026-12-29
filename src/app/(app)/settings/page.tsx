import type { Metadata } from "next";
import { Settings } from "./view";

export const metadata: Metadata = { title: "Settings", description: "Product prices, appearance and sample data." };
export default function Page() {
  return <Settings />;
}
