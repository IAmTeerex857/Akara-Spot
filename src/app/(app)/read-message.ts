"use server";

import { MAX_MESSAGE, type Reading, readWithAI } from "@/lib/ai";
import { MAX_ORDERS } from "@/lib/parse";
import { serverClient } from "@/lib/supabase/server";

/** Reads pasted messages for the office, each one on its own. Null for any the AI cannot read, and the browser then uses its own reader. */
export async function readMessages(messages: string[]): Promise<(Reading | null)[]> {
  if (!Array.isArray(messages) || messages.length > MAX_ORDERS || messages.some((m) => typeof m !== "string" || !m.trim()) || messages.join("").length > MAX_MESSAGE) return [];
  const s = await serverClient();
  const { data } = await s.auth.getUser();
  if (!data.user) return [];
  const { data: me } = await s.from("profiles").select("role, active").eq("id", data.user.id).maybeSingle();
  if (!me?.active || !["owner", "staff"].includes(me.role)) return [];
  const { data: products } = await s.from("products").select("id, name").order("sort");
  if (!products?.length) return [];
  return Promise.all(messages.map((m) => readWithAI(m.trim(), products).catch((e) => {
    // The reason only. Never the customer's message.
    console.error("readMessages:", e instanceof Error ? e.message : "unknown error");
    return null;
  })));
}
