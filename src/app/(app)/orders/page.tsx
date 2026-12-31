import type { Metadata } from "next";
import { Orders } from "./view";

export const metadata: Metadata = { title: "Orders", description: "Every walk-in, direct and market order, with payments and what is still owed." };
export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  const { q = "", status } = await searchParams;
  return <Orders key={`${q}|${status}`} q={String(q)} status={status === "pre" ? "pre" : status === "pending" ? "credit" : "all"} />;
}
