"use server";

import { after } from "next/server";
import { newPassword } from "@/lib/email/messages";
import { ownerEmail, passwordLink, passwordToken, send } from "@/lib/email/send";
import { adminClient } from "@/lib/supabase/admin";

export interface ForgotState { error?: string; email?: string; sent?: boolean }

/** Says the same thing, just as fast, whether or not the email has a login. So nobody can use this to find out who works here. */
export async function askForLink(_: ForgotState, form: FormData): Promise<ForgotState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase().slice(0, 254);
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Enter your full email address", email };
  after(async () => {
    const db = adminClient();
    const { data: p } = await db.from("profiles").select("id, name, active").eq("email", email).maybeSingle();
    if (!p?.active) return;
    const { data: allowed, error } = await db.rpc("claim_email", { p_user: p.id, p_kind: "forgot", p_gap_seconds: 60, p_per_day: 5 });
    if (error) console.error("email: limit check failed", error.code);
    if (!allowed) return;
    const token = await passwordToken(email);
    if (token) await send(email, newPassword({ name: p.name, link: passwordLink(token) }), { replyTo: await ownerEmail() });
  });
  return { sent: true, email };
}
