import "server-only";
import { randomUUID } from "node:crypto";
import { priceOf } from "@/lib/bachs";
import { liraPrices, streetNaira } from "@/lib/rates";
import { adminClient } from "@/lib/supabase/admin";

const HOUR = 36e5;
export const linksReady = () => Boolean(process.env.BACHS_API_KEY && process.env.BACHS_WEBHOOK_SECRET);
export interface PayPage { url: string; lira: number; naira: number; expiresAt: string }

/** Whole naira for an amount in lira, at the street rate. */
export async function nairaFor(lira: number) {
  const [l, n] = await Promise.all([liraPrices(), streetNaira()]);
  return priceOf(lira, l.usd, n.usd);
}

/** A payment page for exactly this much of an order. The caller has checked who is asking and what is owed. Null when it is too little to charge. */
export async function makeLink(orderId: string, lira: number, by: string | null): Promise<PayPage | null> {
  const db = adminClient();
  // The same amount asked again gets the same page, while it has a good while left to run.
  const { data: had } = await db.from("payment_links").select("url, lira, naira, expires_at").eq("order_id", orderId).eq("lira", lira).is("paid_at", null).gt("expires_at", new Date(Date.now() + 6 * HOUR).toISOString()).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (had) return { url: had.url, lira: had.lira, naira: had.naira, expiresAt: had.expires_at };
  const { naira, pricing } = await nairaFor(lira);
  if (!(naira >= 100)) return null;
  const id = randomUUID();
  const res = await fetch("https://api.bachs.io/v1/checkout-sessions", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.BACHS_API_KEY}`, "content-type": "application/json", "idempotency-key": id },
    body: JSON.stringify({ pricing, reference: `akara-${id}`, expires_in_minutes: 1440, metadata: { business: "Akara Spot", order_id: orderId } }),
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  const made = await res.json().catch(() => null);
  if (!res.ok || typeof made?.checkout_id !== "string" || !String(made?.checkout_url).startsWith("https://checkout.bachs.io/")) throw new Error(`Bachs said ${res.status} ${made?.error_code ?? ""}`);
  const expiresAt = made.expires_at ?? new Date(Date.now() + 24 * HOUR).toISOString();
  // A page we could not remember must never be sent out, because its payment would not reach the order.
  const { error } = await db.from("payment_links").insert({ id, order_id: orderId, checkout_id: made.checkout_id, url: made.checkout_url, lira, naira, expires_at: expiresAt, created_by: by });
  if (error) throw new Error(`not stored ${error.code}`);
  return { url: made.checkout_url, lira, naira, expiresAt };
}
