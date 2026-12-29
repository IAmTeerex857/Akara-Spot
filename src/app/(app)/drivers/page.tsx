import type { Metadata } from "next";
import { Drivers } from "./view";

export const metadata: Metadata = { title: "Drivers & Routes", description: "Drivers, their routes and the stores on each route." };
export default function Page() {
  return <Drivers />;
}
