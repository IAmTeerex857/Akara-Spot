import type { Metadata } from "next";
import { Deliveries } from "./view";

export const metadata: Metadata = { title: "Deliveries", description: "Runs, stores served and units delivered, by driver and period." };
export default function Page() {
  return <Deliveries />;
}
