import type { Metadata } from "next";
import { Orders } from "./view";

export const metadata: Metadata = { title: "Orders" };
export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  const { q = "", status } = await searchParams;
  return <Orders key={`${q}|${status}`} q={String(q)} pending={status === "pending"} />;
}
