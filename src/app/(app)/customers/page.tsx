import type { Metadata } from "next";
import { Customers } from "./view";

export const metadata: Metadata = { title: "Customers", description: "Saved customers and what they have ordered." };
export default function Page() {
  return <Customers />;
}
