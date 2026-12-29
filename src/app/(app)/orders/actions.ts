"use server";

import { balanceOf } from "@/lib/calc";
import { type PayPage, linksReady, makeLink } from "@/lib/pay-link";
import { fromRow } from "@/lib/rows";
import { office } from "@/lib/office";

export type LinkResult = ({ ok: true } & PayPage) | { ok: false; error: string };
const no = (error: string): LinkResult => ({ ok: false, error });

/** A payment page for exactly what this order still owes. The amount comes from the database, never from the browser. */
export async function paymentLink(orderId: string): Promise<LinkResult> {
  if (!linksReady()) return no("Payment links are not set up yet");
  if (typeof orderId !== "string" || !/^[0-9a-f-]{36}$/i.test(orderId)) return no("That order no longer exists");
  const who = await office();
  if (who.error !== undefined) return no(who.error);
  const { data: row } = await who.db.from("orders").select("*").eq("id", orderId).is("deleted_at", null).maybeSingle();
  if (!row) return no("That order no longer exists");
  const lira = balanceOf(fromRow("orders", row));
  if (!lira) return no("Nothing is owed on this order");
  try {
    const page = await makeLink(orderId, lira, who.id);
    return page ? { ok: true, ...page } : no("That is too little for a payment link. Take it in cash");
  } catch (e) {
    console.error("payment link:", e instanceof Error ? e.message : "unknown error");
    return no("Could not make a payment link. Try again in a moment");
  }
}
