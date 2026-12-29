"use server";

import { redirect } from "next/navigation";
import { configured, isOwner } from "@/lib/supabase/config";
import { serverClient } from "@/lib/supabase/server";

export interface LoginState {
  error?: string;
  email?: string;
}

export async function signIn(_: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password", email };
  if (!configured) return { error: "Sign-in is not set up on this server yet", email };

  const supabase = await serverClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    if (error.status === 429) return { error: "Too many tries. Wait a minute, then try again", email };
    if (error.status && error.status < 500) return { error: "That email and password do not match", email };
    return { error: "Could not reach the sign-in service. Try again", email };
  }
  if (!isOwner(data.user)) {
    await supabase.auth.signOut({ scope: "local" });
    return { error: "This account does not have access to the admin", email };
  }
  redirect("/");
}

export async function signOut() {
  if (configured) await (await serverClient()).auth.signOut({ scope: "local" });
  redirect("/login");
}
