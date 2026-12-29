import type { Metadata } from "next";
import { Customers } from "./view";

export const metadata: Metadata = { title: "Customers" };
export default function Page() {
  return <Customers />;
}
