"use server";

import { MAX_MESSAGE, type Reading, readWithAI } from "@/lib/ai";
import { serverClient } from "@/lib/supabase/server";

/** Reads a pasted message for the office. Returns null when the AI cannot, and the browser then uses its own reader. */
export async function readMessage(message: string): Promise<Reading | null> {
  if (typeof message !== "string" || !message.trim() || message.length > MAX_MESSAGE) return null;
  const s = await serverClient();
  const { data } = await s.auth.getUser();
  if (!data.user) return null;
  const { data: me } = await s.from("profiles").select("role, active").eq("id", data.user.id).maybeSingle();
  if (!me?.active || !["owner", "staff"].includes(me.role)) return null;
  const { data: products } = await s.from("products").select("id, name").order("sort");
  if (!products?.length) return null;
  try {
    return await readWithAI(message.trim(), products);
  } catch (e) {
    // The reason only. Never the customer's message.
    console.error("readMessage:", e instanceof Error ? e.message : "unknown error");
    return null;
  }
}
