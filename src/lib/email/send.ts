import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { type Email, render } from "./template";

/** Links in emails always use this address, never the one a request claims to come from. */
export const SITE = process.env.SITE_URL || "https://akaraspot.xyz";
const FROM = "Akara Spot <team@akaraspot.xyz>";

/** True once Resend has taken it. Logs the reason when it has not, never the address or the content. */
export async function send(to: string, email: Email, opts: { replyTo?: string | null; once?: string } = {}): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) { console.error("email: RESEND_API_KEY is not set"); return false; }
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json", ...(opts.once && { "idempotency-key": opts.once }) },
      body: JSON.stringify({ from: FROM, to: [to], ...(opts.replyTo && opts.replyTo !== to && { reply_to: opts.replyTo }), ...render(email, SITE) }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) console.error("email: refused", r.status, ((await r.json().catch(() => ({}))) as { name?: string }).name);
    return r.ok;
  } catch (e) {
    console.error("email: failed", e instanceof Error ? e.name : "unknown");
    return false;
  }
}

/** Everyone who deals with orders: owners and office staff, never drivers or people who are switched off. */
export async function officeTeam(): Promise<{ id: string; email: string }[]> {
  const { data, error } = await adminClient().from("profiles").select("id, email").in("role", ["owner", "staff"]).eq("active", true);
  if (error) console.error("email: no team list", error.code);
  return data ?? [];
}

/** Replies go to the owner, so nobody writes to an address no one reads. */
export async function ownerEmail(): Promise<string | null> {
  const { data } = await adminClient().from("profiles").select("email").eq("role", "owner").eq("active", true).order("created_at").limit(1).maybeSingle();
  return data?.email ?? null;
}

/** A link that lets this person choose a password, once. Making a new one cancels the last.
    The secret sits after the #, which browsers never send, so it stays out of every server log. */
export async function passwordToken(email: string): Promise<string | null> {
  const { data, error } = await adminClient().auth.admin.generateLink({ type: "recovery", email });
  if (error) console.error("email: no link", error.code ?? error.status);
  return data.properties?.hashed_token ?? null;
}
export const passwordLink = (token: string) => `${SITE}/set-password#${token}`;
