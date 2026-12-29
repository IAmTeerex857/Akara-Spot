import type { Metadata } from "next";
import { Drivers } from "./view";

export const metadata: Metadata = { title: "Drivers & Routes" };
export default function Page() {
  return <Drivers />;
}
