"use server";

import { createClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { passwordChanged } from "@/lib/email/messages";
import { SITE, ownerEmail, passwordToken, send } from "@/lib/email/send";
import { passwordProblem } from "@/lib/password";
import { adminClient } from "@/lib/supabase/admin";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/config";
import { serverClient } from "@/lib/supabase/server";

export interface SetState { error?: string; expired?: boolean; /** A fresh one, when the first was used up but the password was refused. */ token?: string }

export async function setPassword(_: SetState, form: FormData): Promise<SetState> {
  const token = String(form.get("token") ?? "");
  const password = String(form.get("password") ?? "");
  // Check the password first: using the link is the part that cannot be repeated.
  const weak = passwordProblem(password);
  if (weak) return { error: weak, token };
  if (!/^[\w-]{20,200}$/.test(token)) return { expired: true };

  const once = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await once.auth.verifyOtp({ type: "recovery", token_hash: token });
  if (error || !data.user?.email) {
    if (error?.code === "user_banned") return { error: "This login has been switched off. Ask the owner", token };
    if (error?.status === 429) return { error: "Too many tries. Wait a minute, then try again", token };
    if (!error?.status || error.status >= 500) return { error: "Could not reach the sign-in service. Try again", token };
    return { expired: true };
  }
  const { id, email, app_metadata: meta } = data.user;
  const db = adminClient();
  const { data: p } = await db.from("profiles").select("name, active").eq("id", id).maybeSingle();
  if (!p?.active) {
    await once.auth.signOut({ scope: "local" });
    return { error: "This login has been switched off. Ask the owner" };
  }
  const saved = await db.auth.admin.updateUserById(id, { password, app_metadata: { invited: false } });
  if (saved.error) {
    await once.auth.signOut({ scope: "local" });
    return { error: saved.error.code === "weak_password" ? "Choose a stronger password" : "Could not save the password. Try again", token: (await passwordToken(email)) ?? undefined };
  }
  // Their first password is no surprise. Any later one gets a note, in case it was not them.
  if (!meta.invited) after(async () => { await send(email, passwordChanged({ name: p.name, by: "you", site: SITE }), { replyTo: await ownerEmail() }); });

  const s = await serverClient();
  const { error: failed } = await s.auth.signInWithPassword({ email, password });
  if (failed) redirect("/login");
  // Whoever else was signed in with the old password is out.
  await s.auth.signOut({ scope: "others" });
  redirect("/");
}
