"use server";

import { redirect } from "next/navigation";
import { configured } from "@/lib/supabase/config";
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
    if (error.code === "user_banned") return { error: "This login has been switched off. Ask the owner", email };
    if (error.status && error.status < 500) return { error: "That email and password do not match", email };
    return { error: "Could not reach the sign-in service. Try again", email };
  }
  const { data: profile, error: failed } = await supabase.from("profiles").select("active").eq("id", data.user.id).maybeSingle();
  if (failed) {
    await supabase.auth.signOut({ scope: "local" });
    return { error: "Could not check your access. Try again", email };
  }
  if (!profile?.active) {
    await supabase.auth.signOut({ scope: "local" });
    return { error: "This login has been switched off. Ask the owner", email };
  }
  redirect("/");
}

export async function signOut() {
  if (configured) await (await serverClient()).auth.signOut({ scope: "local" });
  redirect("/login");
}
