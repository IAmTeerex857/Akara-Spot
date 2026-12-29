import { redirect } from "next/navigation";
import { Shell } from "@/components/shell";
import { configured, isOwner } from "@/lib/supabase/config";
import { serverClient } from "@/lib/supabase/server";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!configured) redirect("/login");
  const { data } = await (await serverClient()).auth.getClaims();
  if (!isOwner(data?.claims)) redirect("/login");
  return <Shell email={String(data?.claims.email ?? "")}>{children}</Shell>;
}
