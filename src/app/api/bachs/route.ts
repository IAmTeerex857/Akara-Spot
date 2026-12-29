import { after } from "next/server";
import { fromBachs } from "@/lib/bachs";
import { paidThanks } from "@/lib/chat";
import { canSend, sendAll } from "@/lib/chat-send";
import { linkNeedsCheck } from "@/lib/email/messages";
import { SITE, send } from "@/lib/email/send";
import { balanceOf } from "@/lib/calc";
import { fromRow } from "@/lib/rows";
import { adminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Bachs calls this when a payment lands. The account is shared with another business, so payments that are not for one of our links are ignored and never stored. */
export async function POST(request: Request) {
  const secret = process.env.BACHS_WEBHOOK_SECRET;
  if (!secret) return new Response("Not set up", { status: 503 });
  const raw = await request.text();
  if (!fromBachs(raw, request.headers.get("x-bachs-signature-v2"), secret)) return new Response("Not allowed", { status: 401 });
  let event: { type?: string; data?: { checkout_id?: unknown; status?: unknown } };
  try { event = JSON.parse(raw); } catch { return new Response("Not JSON", { status: 400 }); }
  const checkout = event?.data?.checkout_id;
  if (event?.type !== "collection.succeeded" || typeof checkout !== "string") return new Response("OK");

  const db = adminClient();
  // "Accepted" means some other amount came in, so a person has to look before the order counts as paid.
  if (event.data!.status !== "SUCCEEDED" && event.data!.status !== "OVERPAID") {
    const { data } = await db.from("payment_links").select("id, lira, naira, orders(party)").eq("checkout_id", checkout).maybeSingle();
    if (data) after(() => tell(checkout, { party: (data.orders as unknown as { party: string } | null)?.party ?? "", lira: data.lira, naira: data.naira, credited: 0, reason: "amount" }));
    return new Response("OK");
  }
  const { data, error } = await db.rpc("settle_payment_link", { p_checkout: checkout });
  if (error) {
    console.error("bachs, settling:", error.code);
    return new Response("Try again", { status: 500 });
  }
  const r = data[0];
  if (r.credited > 0 && r.outcome !== "already") after(() => thank(r.order_id, r.credited));
  if (r.outcome === "extra") after(() => tell(checkout, { ...r, reason: "extra" }));
  return new Response("OK");
}

/** Only for orders that came in on WhatsApp. */
async function thank(orderId: string, paid: number) {
  if (!canSend()) return;
  const db = adminClient();
  const [{ data: r }, { data: o }] = await Promise.all([db.from("requests").select("id, sender, phone").eq("id", orderId).maybeSingle(), db.from("orders").select("*").eq("id", orderId).maybeSingle()]);
  if (!r || !o) return;
  const out = await sendAll(r, [paidThanks(paid, balanceOf(fromRow("orders", o)))]);
  await db.rpc("move_request", { p_id: r.id, p_out: out });
}

async function tell(checkout: string, v: { party: string; lira: number; naira: number; credited: number; reason: "extra" | "amount" }) {
  const { data } = await adminClient().from("profiles").select("id, email").eq("role", "owner").eq("active", true);
  await Promise.all((data ?? []).map((o) => send(o.email, linkNeedsCheck({ ...v, site: SITE }), { once: `link-${checkout}-${o.id}` })));
}
