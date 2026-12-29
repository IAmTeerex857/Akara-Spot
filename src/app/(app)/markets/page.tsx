import type { Metadata } from "next";
import { Markets } from "./view";

export const metadata: Metadata = { title: "Markets", description: "Markets supplied wholesale, their terms and what each one owes." };
export default function Page() {
  return <Markets />;
}
