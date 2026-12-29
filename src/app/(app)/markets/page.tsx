import type { Metadata } from "next";
import { Markets } from "./view";

export const metadata: Metadata = { title: "Markets" };
export default function Page() {
  return <Markets />;
}
