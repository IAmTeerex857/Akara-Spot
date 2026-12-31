"use server";

import { balanceOf } from "@/lib/calc";
import { DECLINED, type Out, paidThanks, update } from "@/lib/chat";
import { canSend, sendAll, whyNot } from "@/lib/chat-send";
import { format } from "@/lib/money";
import { office } from "@/lib/office";
import { linksReady, makeLink, nairaFor } from "@/lib/pay-link";
import { type Row, fromRow, toShop } from "@/lib/rows";
import { adminClient } from "@/lib/supabase/admin";
import type { Stage } from "@/lib/types";

export type Told = { ok: true; note?: string } | { ok: false; error: string };
const no = (error: string): Told => ({ ok: false, error });
const UUID = /^[0-9a-f-]{36}$/i;

/** The caller, once they are known to be in the office, and the chat they mean. */
async function chat(id: string) {
  if (!canSend()) return { error: "WhatsApp is not connected yet" };
  const who = await office();
  if (who.error !== undefined) return { error: who.error };
  if (typeof id !== "string" || !UUID.test(id)) return { error: "That chat no longer exists" };
  const { data } = await who.db.from("requests").select("*").eq("id", id).maybeSingle();
  return data ? { r: data as Row, who, error: undefined } : { error: "That chat no longer exists" };
}
async function say(r: Row, out: Out, more: object = {}): Promise<Told> {
  const kept = await sendAll({ sender: r.sender, phone: r.phone }, [out]);
  const { error } = await adminClient().rpc("move_request", { p_id: r.id, p_out: kept, ...(kept[0].failed ? {} : more) });
  if (error) console.error("whatsapp, keeping what we sent:", error.code);
  return kept[0].failed ? no(whyNot(kept[0].failed)) : { ok: true };
}

/** Someone in the office answers. The automatic replies stay quiet for this person until the chat is closed. */
export async function reply(id: string, text: string): Promise<Told> {
  const words = String(text ?? "").trim();
  if (!words) return no("Type a message first");
  if (words.length > 4000) return no("That is too long for one message");
  const c = await chat(id);
  if (c.error !== undefined) return no(c.error);
  return say(c.r, { text: words }, { p_human: true, p_status: "waiting" });
}

/** Tells them we cannot take the order, and closes it. */
export async function decline(id: string): Promise<Told> {
  const c = await chat(id);
  if (c.error !== undefined) return no(c.error);
  if (c.r.status !== "waiting") return no("Someone has already dealt with this message");
  return say(c.r, DECLINED, { p_status: "dismissed" });
}

const BEFORE: Record<Stage, (Stage | null)[]> = { confirmed: [null], sent: [null, "confirmed"], done: [null, "confirmed", "sent"] };
/** Tells the customer how their order is going. Each update goes out once, however many people press the button. */
export async function tell(orderId: string, stage: Stage): Promise<Told> {
  if (!(stage in BEFORE)) return no("That is not an update");
  const c = await chat(orderId);
  if (c.error !== undefined) return no(c.error);
  const { data: row } = await c.who.db.from("orders").select("*").eq("id", orderId).is("deleted_at", null).maybeSingle();
  if (!row) return no("That order no longer exists");
  const order = fromRow("orders", row), was = (order.stage ?? null) as Stage | null;
  if (!BEFORE[stage].includes(was)) return no("They have already been told");
  const db = adminClient(), owed = balanceOf(order), pay = order.delivery?.pay;

  // Taken before sending, so two people pressing at once send it once.
  const mine = db.from("orders").update({ stage }).eq("id", orderId);
  const { data: taken, error } = await (was ? mine.eq("stage", was) : mine.is("stage", null)).select("id");
  if (error) return no("That did not save. Try again");
  if (!taken.length) return no("They have already been told");

  const more: { naira?: string; bank?: string; url?: string } = {};
  let note: string | undefined;
  if (stage === "confirmed" && owed && (pay === "bank" || pay === "link")) try {
    if (pay === "bank") {
      const { data } = await db.from("settings").select("*").single();
      more.bank = data ? toShop(data).bank.trim() : "";
      more.naira = format((await nairaFor(owed)).naira, "NGN");
    } else if (linksReady()) {
      const page = await makeLink(orderId, owed, c.who.id);
      if (page) { more.url = page.url; more.naira = format(page.naira, "NGN"); }
    }
  } catch (e) { console.error("whatsapp, payment details:", e instanceof Error ? e.message : "unknown error"); }
  if (stage === "confirmed" && owed && ((pay === "bank" && !(more.bank && more.naira)) || (pay === "link" && !more.url))) note = "They were told it is confirmed, but the payment details could not be made. Send them yourself";

  const told = await say(c.r, update(stage, { ...order, owed, how: order.delivery?.how, pay }, more));
  // Not sent, so it can be tried again.
  if (!told.ok) { await db.from("orders").update({ stage: was }).eq("id", orderId).eq("stage", stage); return told; }
  // In their hands now, so a pre-order becomes a sale. Whether it was paid is recorded separately.
  if (stage === "done" && order.pre) {
    const { error: left } = await c.who.db.rpc("deliver_order", { p_order: orderId, p_paid: false });
    if (left) note = "They have been thanked, but the order still says Pre-order. Open it and mark it as delivered";
  }
  return { ok: true, note };
}

/** Tells the customer that a transfer the office has just recorded arrived. Online payments are thanked by themselves, and cash is paid in person. */
export async function thank(orderId: string): Promise<Told> {
  const c = await chat(orderId);
  if (c.error !== undefined) return no(c.error);
  const { data: row } = await c.who.db.from("orders").select("*").eq("id", orderId).is("deleted_at", null).maybeSingle();
  if (!row) return no("That order no longer exists");
  const order = fromRow("orders", row), last = order.payments.at(-1);
  if (!last || last.via === "link") return no("There is no new payment to tell them about");
  return say(c.r, paidThanks(last.amount, balanceOf(order)));
}
