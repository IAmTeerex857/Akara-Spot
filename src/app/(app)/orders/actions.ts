"use server";

import { randomUUID } from "node:crypto";
import { priceOf } from "@/lib/bachs";
import { balanceOf } from "@/lib/calc";
import { liraPrices, streetNaira } from "@/lib/rates";
import { fromRow } from "@/lib/rows";
import { adminClient } from "@/lib/supabase/admin";
import { serverClient } from "@/lib/supabase/server";

export type LinkResult = { ok: true; url: string; lira: number; naira: number; expiresAt: string } | { ok: false; error: string };
const no = (error: string): LinkResult => ({ ok: false, error });
const HOUR = 36e5;

/** A payment page for exactly what this order still owes. The amount comes from the database, never from the browser. */
export async function paymentLink(orderId: string): Promise<LinkResult> {
  const key = process.env.BACHS_API_KEY;
  if (!key || !process.env.BACHS_WEBHOOK_SECRET) return no("Payment links are not set up yet");
  if (typeof orderId !== "string" || !/^[0-9a-f-]{36}$/i.test(orderId)) return no("That order no longer exists");
  const s = await serverClient();
  const { data: who } = await s.auth.getUser();
  if (!who.user) return no("Your session ended. Sign in again");
  const { data: me } = await s.from("profiles").select("role, active").eq("id", who.user.id).maybeSingle();
  if (!me?.active || !["owner", "staff"].includes(me.role)) return no("Your login does not allow that");
  const { data: row } = await s.from("orders").select("*").eq("id", orderId).is("deleted_at", null).maybeSingle();
  if (!row) return no("That order no longer exists");
  const lira = balanceOf(fromRow("orders", row));
  if (!lira) return no("Nothing is owed on this order");

  const db = adminClient();
  // The same amount asked again gets the same page, while it has a good while left to run.
  const { data: had } = await db.from("payment_links").select("url, lira, naira, expires_at").eq("order_id", orderId).eq("lira", lira).is("paid_at", null).gt("expires_at", new Date(Date.now() + 6 * HOUR).toISOString()).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (had) return { ok: true, url: had.url, lira: had.lira, naira: had.naira, expiresAt: had.expires_at };

  try {
    const [l, n] = await Promise.all([liraPrices(), streetNaira()]);
    const { naira, pricing } = priceOf(lira, l.usd, n.usd);
    if (!(naira >= 100)) return no("That is too little for a payment link. Take it in cash");
    const id = randomUUID();
    const res = await fetch("https://api.bachs.io/v1/checkout-sessions", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "idempotency-key": id },
      body: JSON.stringify({ pricing, reference: `akara-${id}`, expires_in_minutes: 1440, metadata: { business: "Akara Spot", order_id: orderId } }),
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    const made = await res.json().catch(() => null);
    if (!res.ok || typeof made?.checkout_id !== "string" || !String(made?.checkout_url).startsWith("https://checkout.bachs.io/")) throw new Error(`Bachs said ${res.status} ${made?.error_code ?? ""}`);
    const expiresAt = made.expires_at ?? new Date(Date.now() + 24 * HOUR).toISOString();
    // A page we could not remember must never be sent out, because its payment would not reach the order.
    const { error } = await db.from("payment_links").insert({ id, order_id: orderId, checkout_id: made.checkout_id, url: made.checkout_url, lira, naira, expires_at: expiresAt, created_by: who.user.id });
    if (error) throw new Error(`not stored ${error.code}`);
    return { ok: true, url: made.checkout_url, lira, naira, expiresAt };
  } catch (e) {
    console.error("payment link:", e instanceof Error ? e.message : "unknown error");
    return no("Could not make a payment link. Try again in a moment");
  }
}
