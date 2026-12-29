import type { Metadata } from "next";
import { Expenses } from "./view";

export const metadata: Metadata = { title: "Expenses", description: "What the business spends, by category." };
export default function Page() {
  return <Expenses />;
}
