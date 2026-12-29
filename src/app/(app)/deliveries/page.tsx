import type { Metadata } from "next";
import { Deliveries } from "./view";

export const metadata: Metadata = { title: "Deliveries" };
export default function Page() {
  return <Deliveries />;
}
