import { redirect } from "next/navigation";
import { NoAccess } from "@/components/no-access";
import { Shell } from "@/components/shell";
import { configured } from "@/lib/supabase/config";
import { serverClient } from "@/lib/supabase/server";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!configured) redirect("/login");
  const supabase = await serverClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect("/login");
  const { data: p, error } = await supabase.from("profiles").select("id, name, email, role, driver_id, active").eq("id", data.claims.sub).maybeSingle();
  if (error) throw new Error("Could not check access");
  if (!p?.active) return <NoAccess />;
  return <Shell me={{ id: p.id, name: p.name, email: p.email, role: p.role, driverId: p.driver_id ?? undefined }}>{children}</Shell>;
}
