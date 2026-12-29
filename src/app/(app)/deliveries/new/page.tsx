import type { Metadata } from "next";
import { LogRun } from "./view";

export const metadata: Metadata = { title: "Log a run", description: "Tick off stores and enter the units dropped at each one." };
export default function Page() {
  return <LogRun />;
}
