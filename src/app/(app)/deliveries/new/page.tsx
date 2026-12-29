import type { Metadata } from "next";
import { LogRun } from "./view";

export const metadata: Metadata = { title: "Log a run" };
export default function Page() {
  return <LogRun />;
}
