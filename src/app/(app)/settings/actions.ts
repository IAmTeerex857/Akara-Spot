"use server";

import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { newPassword, passwordChanged, roleChanged, welcome } from "@/lib/email/messages";
import { SITE, ownerEmail, passwordLink, passwordToken, send } from "@/lib/email/send";
import { passwordProblem } from "@/lib/password";
import { adminClient } from "@/lib/supabase/admin";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/config";
import { serverClient } from "@/lib/supabase/server";
import type { Role } from "@/lib/types";

export interface Member {
  id: string;
  name: string;
  email: string;
  role: Role;
  driverId?: string;
  active: boolean;
}
export type Result = { ok: true } | { ok: false; error: string };
const no = (error: string): { ok: false; error: string } => ({ ok: false, error });
const ROLE: Role[] = ["owner", "staff", "driver"];
const UUID = /^[0-9a-f-]{36}$/i;

/** Asks Supabase who is calling, then the database what they are. Never trusts the browser for either. */
async function owner(): Promise<string | null> {
  const s = await serverClient();
  const { data } = await s.auth.getUser();
  if (!data.user) return null;
  const { data: p } = await s.from("profiles").select("role, active").eq("id", data.user.id).maybeSingle();
  return p?.active && p.role === "owner" ? data.user.id : null;
}

export async function listMembers(): Promise<Member[]> {
  if (!(await owner())) return [];
  const { data, error } = await (await serverClient()).from("profiles").select("id, name, email, role, driver_id, active").order("created_at");
  if (error) throw new Error("Could not load the team");
  return data.map((p) => ({ id: p.id, name: p.name, email: p.email, role: p.role, driverId: p.driver_id ?? undefined, active: p.active }));
}

/** A driver login needs a driver record. "new" makes one with the person's name. */
async function driverFor(role: Role, driverId: string | undefined, name: string) {
  if (role !== "driver") return { id: null };
  const db = adminClient();
  if (driverId === "new") {
    const { data, error } = await db.from("drivers").insert({ name }).select("id").single();
    return error ? { error: "Could not add the driver record" } : { id: data.id as string };
  }
  if (!driverId || !UUID.test(driverId)) return { error: "Choose which driver this login is for" };
  const { data } = await db.from("drivers").select("id").eq("id", driverId).is("deleted_at", null).maybeSingle();
  return data ? { id: data.id as string } : { error: "That driver no longer exists" };
}

type Person = { name: string; email: string; role: Role };
async function sendLink(p: Person, invited: boolean): Promise<boolean> {
  const token = await passwordToken(p.email);
  if (!token) return false;
  const link = passwordLink(token);
  return send(p.email, invited ? welcome({ ...p, link }) : newPassword({ name: p.name, link }), { replyTo: await ownerEmail() });
}

/** Makes the login and emails them a link to choose their password. The login stays even when the email fails, so it can be sent again. */
export async function addMember(v: { name: string; email: string; role: Role; driverId?: string }): Promise<{ ok: true; id: string; emailed: boolean } | { ok: false; error: string }> {
  if (!(await owner())) return no("Only the owner can change the team");
  const name = String(v.name ?? "").trim().slice(0, 120);
  const email = String(v.email ?? "").trim().toLowerCase();
  if (!name) return no("Enter their name");
  if (!/^\S+@\S+\.\S+$/.test(email)) return no("Enter a full email address");
  if (!ROLE.includes(v.role)) return no("Choose a role");
  const db = adminClient();
  // Nobody ever sees this password. It only holds the place until they choose their own.
  const { data, error } = await db.auth.admin.createUser({ email, password: randomBytes(32).toString("base64url"), email_confirm: true, app_metadata: { invited: true } });
  if (error) return no(error.code === "email_exists" ? "Someone already signs in with that email" : error.code === "email_address_invalid" || error.code === "validation_failed" ? "That email address does not look right" : "Could not create the login. Try again");
  const driver = await driverFor(v.role, v.driverId, name);
  const saved = "error" in driver ? { error: { message: driver.error } } : await db.from("profiles").insert({ id: data.user.id, name, email, role: v.role, driver_id: driver.id });
  if (saved.error) {
    // Half a login is worse than none.
    await db.auth.admin.deleteUser(data.user.id);
    return no("error" in driver ? driver.error! : "Could not create the login. Try again");
  }
  return { ok: true, id: data.user.id, emailed: await sendLink({ name, email, role: v.role }, true) };
}

/** A new link, for someone who lost the first one or forgot their password. */
export async function emailMemberLink(id: string): Promise<Result> {
  if (!(await owner())) return no("Only the owner can change the team");
  if (!UUID.test(id)) return no("That login no longer exists");
  const db = adminClient();
  const [{ data: p }, { data: u }] = await Promise.all([db.from("profiles").select("name, email, role, active").eq("id", id).maybeSingle(), db.auth.admin.getUserById(id)]);
  if (!p || !u.user) return no("That login no longer exists");
  if (!p.active) return no("This login is switched off. Switch it back on first");
  return (await sendLink(p as Person, u.user.app_metadata.invited === true)) ? { ok: true } : no("The email did not go. Try again, or set a password yourself below");
}

export async function updateMember(id: string, v: { name: string; role: Role; driverId?: string; active: boolean }): Promise<Result> {
  const me = await owner();
  if (!me) return no("Only the owner can change the team");
  if (!UUID.test(id)) return no("That login no longer exists");
  const name = String(v.name ?? "").trim().slice(0, 120);
  if (!name) return no("Enter their name");
  if (!ROLE.includes(v.role)) return no("Choose a role");
  // The owner in charge can never lock themselves out.
  if (id === me && (v.role !== "owner" || !v.active)) return no("You cannot change your own role or switch yourself off");
  const driver = await driverFor(v.role, v.driverId, name);
  if ("error" in driver) return no(driver.error!);
  const db = adminClient();
  const { data: was } = await db.from("profiles").select("role").eq("id", id).maybeSingle();
  const { data, error } = await db.from("profiles").update({ name, role: v.role, driver_id: driver.id, active: Boolean(v.active) }).eq("id", id).select("email").maybeSingle();
  if (error || !data) return no("Could not save that. Try again");
  if (was && was.role !== v.role && v.active) after(async () => { await send(data.email, roleChanged({ name, from: was.role as Role, to: v.role, site: SITE }), { replyTo: await ownerEmail() }); });
  // The profile already blocks access. This stops new sign-ins too.
  const ban = await db.auth.admin.updateUserById(id, { ban_duration: v.active ? "none" : "876000h" });
  return ban.error ? no("Saved, but sign-in could not be updated. Save once more") : { ok: true };
}

export async function resetMemberPassword(id: string, password: string): Promise<Result> {
  const me = await owner();
  if (!me) return no("Only the owner can change the team");
  if (id === me) return no("Change your own password under Your password");
  const weak = passwordProblem(password);
  if (weak) return no(weak);
  const db = adminClient();
  const { data } = await db.from("profiles").select("name, email").eq("id", id).maybeSingle();
  if (!data) return no("That login no longer exists");
  const { error } = await db.auth.admin.updateUserById(id, { password, app_metadata: { invited: false } });
  if (error) return no(error.code === "weak_password" ? "Choose a stronger password" : "Could not change the password. Try again");
  after(async () => { await send(data.email, passwordChanged({ name: data.name, by: "owner", site: SITE }), { replyTo: await ownerEmail() }); });
  return { ok: true };
}

export async function changePassword(current: string, next: string): Promise<Result> {
  const s = await serverClient();
  const { data } = await s.auth.getUser();
  if (!data.user?.email) return no("Your session ended. Sign in again");
  const weak = passwordProblem(next);
  if (weak) return no(weak);
  if (current === next) return no("The new password is the same as the old one");
  const check = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const tried = await check.auth.signInWithPassword({ email: data.user.email, password: String(current) });
  if (tried.error) return no(tried.error.status === 429 ? "Too many tries. Wait a minute, then try again" : "Your current password is not right");
  await check.auth.signOut({ scope: "local" });
  const { error } = await s.auth.updateUser({ password: next });
  if (error) return no(error.code === "weak_password" ? "Choose a stronger password" : "Could not change the password. Try again");
  await s.auth.signOut({ scope: "others" });
  const { id, email } = data.user;
  after(async () => {
    const { data: p } = await adminClient().from("profiles").select("name").eq("id", id).maybeSingle();
    await send(email!, passwordChanged({ name: p?.name ?? "", by: "you", site: SITE }), { replyTo: await ownerEmail() });
  });
  return { ok: true };
}
