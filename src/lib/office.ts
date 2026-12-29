import "server-only";
import { serverClient } from "@/lib/supabase/server";

/** Who is calling, when they are the owner or office staff. Asks Supabase and the database, never the browser. */
export async function office() {
  const db = await serverClient();
  const { data } = await db.auth.getUser();
  if (!data.user) return { error: "Your session ended. Sign in again" };
  const { data: me } = await db.from("profiles").select("role, active").eq("id", data.user.id).maybeSingle();
  return me?.active && ["owner", "staff"].includes(me.role) ? { id: data.user.id as string, db, error: undefined } : { error: "Your login does not allow that" };
}
