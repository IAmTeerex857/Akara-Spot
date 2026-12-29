"use server";

import { createClient } from "@supabase/supabase-js";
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
const no = (error: string): Result => ({ ok: false, error });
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
const passwordProblem = (p: unknown) => (typeof p !== "string" || p.length < 8 ? "Use at least 8 characters for the password" : p.length > 72 ? "Use 72 characters or fewer for the password" : null);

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

export async function addMember(v: { name: string; email: string; password: string; role: Role; driverId?: string }): Promise<Result> {
  if (!(await owner())) return no("Only the owner can change the team");
  const name = String(v.name ?? "").trim().slice(0, 120);
  const email = String(v.email ?? "").trim().toLowerCase();
  if (!name) return no("Enter their name");
  if (!/^\S+@\S+\.\S+$/.test(email)) return no("Enter a full email address");
  if (!ROLE.includes(v.role)) return no("Choose a role");
  const weak = passwordProblem(v.password);
  if (weak) return no(weak);
  const db = adminClient();
  const { data, error } = await db.auth.admin.createUser({ email, password: v.password, email_confirm: true });
  if (error) return no(error.code === "email_exists" ? "Someone already signs in with that email" : error.code === "weak_password" ? "Choose a stronger password" : "Could not create the login. Try again");
  const driver = await driverFor(v.role, v.driverId, name);
  const saved = "error" in driver ? { error: { message: driver.error } } : await db.from("profiles").insert({ id: data.user.id, name, email, role: v.role, driver_id: driver.id });
  if (saved.error) {
    // Half a login is worse than none.
    await db.auth.admin.deleteUser(data.user.id);
    return no("error" in driver ? driver.error! : "Could not create the login. Try again");
  }
  return { ok: true };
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
  const { data, error } = await db.from("profiles").update({ name, role: v.role, driver_id: driver.id, active: Boolean(v.active) }).eq("id", id).select("id").maybeSingle();
  if (error || !data) return no("Could not save that. Try again");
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
  const { data } = await db.from("profiles").select("id").eq("id", id).maybeSingle();
  if (!data) return no("That login no longer exists");
  const { error } = await db.auth.admin.updateUserById(id, { password });
  return error ? no(error.code === "weak_password" ? "Choose a stronger password" : "Could not change the password. Try again") : { ok: true };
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
  return { ok: true };
}
