import type { Metadata } from "next";
import { Expenses } from "./view";

export const metadata: Metadata = { title: "Expenses" };
export default function Page() {
  return <Expenses />;
}
