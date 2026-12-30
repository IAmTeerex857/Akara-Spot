import "server-only";
import { after } from "next/server";
import { MAX_MESSAGE, type Reading, readWithAI } from "@/lib/ai";
import { balanceOf, orderTotal } from "@/lib/calc";
import { type Before, type PageOrder, type Shopfront, type Step, PAY, firstName, fromPage, needsReading, next, reminder } from "@/lib/chat";
import { canSend, sendAll, typing } from "@/lib/chat-send";
import { needsPerson, orderWaiting } from "@/lib/email/messages";
import { SITE, officeTeam, send } from "@/lib/email/send";
import { parseMessage } from "@/lib/parse";
import { linksReady } from "@/lib/pay-link";
import { samePhone } from "@/lib/requests";
import { type Row, fromRow, toShop } from "@/lib/rows";
import { adminClient } from "@/lib/supabase/admin";
import type { Cart, ChatMessage, Order } from "@/lib/types";

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const typed = (m: ChatMessage) => m.kind === "text" && !m.pick;
const waitingFor = (r: Row) => (r.messages as ChatMessage[]).filter((m) => !m.out && !m.seen);
const quiet = (r: Row) => r.human || !["chatting", "waiting"].includes(r.status);
/** More than anyone types by hand. */
const FLOOD = 40;

/** Answers whatever someone has sent, in order. Only one of these runs for a person at a time; the others leave it to the one that is running. */
export async function answer(id: string) {
  if (!canSend()) return;
  const db = adminClient(), until = Date.now() + 40_000;
  const move = async (v: object) => {
    const { data, error } = await db.rpc("move_request", { p_id: id, ...v });
    if (error) throw new Error(`saving a step: ${error.code}`);
    return data?.[0] as Row | undefined;
  };
  while (Date.now() < until) {
    const { data: claimed, error } = await db.rpc("claim_request", { p_id: id });
    if (error) return console.error("whatsapp, claiming:", error.code);
    let r = claimed?.[0] as Row | undefined;
    if (!r) return;
    try {
      while (r && !quiet(r) && waitingFor(r).length && Date.now() < until) {
        const latest = Date.now() - 6e5;
        if ((r.messages as ChatMessage[]).filter((m) => !m.out && Date.parse(m.at) > latest).length > FLOOD) { await move({ p_status: "waiting", p_human: true }); break; }
        let batch = take(r);
        // People often send one thought in several messages, so give them a moment.
        for (let n = 0; n < 3 && typed(batch.at(-1)!); n++) {
          const size: number = batch.length;
          await wait(2200);
          const { data } = await db.from("requests").select("*").eq("id", id).maybeSingle();
          if (!data || quiet(data)) { r = data ?? undefined; break; }
          r = data;
          batch = take(data);
          if (batch.length === size) break;
        }
        if (!r || quiet(r) || !batch.length) break;
        void typing(batch.at(-1)!.id);
        r = await one(r, batch, move);
      }
    } catch (e) {
      console.error("whatsapp, answering:", e instanceof Error ? e.message : "unknown error");
      // Someone in the office picks it up, rather than nobody.
      await move({ p_status: "waiting", p_human: true, p_release: true }).catch(() => null);
      return;
    }
    const left = await move({ p_release: true });
    // Something can arrive in the moment before letting go.
    if (!left || quiet(left) || !waitingFor(left).length) return;
  }
}

/** Reminds everyone who stopped halfway an hour ago. The database marks them first, so nobody hears from us twice. */
export async function remind() {
  if (!canSend()) return 0;
  const db = adminClient(), { data, error } = await db.rpc("claim_reminders");
  if (error) throw new Error(`finding who to remind: ${error.code}`);
  await Promise.all((data as Row[]).map(async (r) => {
    try {
      const out = await sendAll({ sender: r.sender, phone: r.phone }, [reminder(r.cart, await shopfront(r))]);
      await db.rpc("move_request", { p_id: r.id, p_out: out });
    } catch (e) { console.error("whatsapp, reminding:", e instanceof Error ? e.message : "unknown error"); }
  }));
  return data.length;
}

/** The next thing to deal with: one tap or file, or several typed messages in a row. */
function take(r: Row): ChatMessage[] {
  const list = waitingFor(r);
  if (!list.length || !typed(list[0])) return list.slice(0, 1);
  const end = list.findIndex((m) => !typed(m));
  return end < 0 ? list : list.slice(0, end);
}

async function one(r: Row, batch: ChatMessage[], move: (v: object) => Promise<Row | undefined>) {
  const shop = await shopfront(r);
  const m = batch.at(-1)!, text = batch.map((b) => b.text).filter(Boolean).join("\n").slice(-MAX_MESSAGE);
  const cart = r.cart ?? undefined;
  let reading: Reading | undefined;
  if (typed(m) && text && needsReading(cart, text, shop)) reading = await readWithAI(text, shop.products, cart?.items ?? []).catch((e) => {
    console.error("whatsapp, reading:", e instanceof Error ? e.message : "unknown error");
    const { party, channel, items } = parseMessage(text, { customers: [], markets: [] });
    return { party, channel, items, missed: [] };
  });
  const step = next(cart, { pick: m.pick, text: m.place ? "" : text, kind: typed(m) ? undefined : m.kind, place: m.place && { ...m.place, label: m.text }, reading }, shop);
  const out = await sendAll({ sender: r.sender, phone: r.phone }, step.out);
  const failed = out.some((o) => o.failed);
  const saved = await move({ p_seen: batch.map((b) => b.id), p_out: out, p_cart: step.cart, p_status: failed && step.status !== "dismissed" ? "waiting" : step.status, p_human: failed || step.human });
  // An order counts as placed even when our thank-you did not get through.
  if (step.tell || failed) await tellOffice(r, step, shop, step.tell ?? "person");
  return saved;
}

async function shopfront(r: Row): Promise<Shopfront> {
  const db = adminClient(), since = Date.now() - 3 * 864e5;
  const [products, settings, markets, before] = await Promise.all([
    db.from("products").select("*").order("sort"),
    db.from("settings").select("*").single(),
    db.from("markets").select("phone").is("deleted_at", null).neq("phone", ""),
    db.from("requests").select("id, updated_at").eq("sender", r.sender).eq("status", "ordered").order("updated_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (products.error || settings.error || markets.error) throw new Error("reading the menu");
  const { data: last } = before.data ? await db.from("orders").select("*").eq("id", before.data.id).is("deleted_at", null).maybeSingle() : { data: null };
  const order = last && fromRow("orders", last), lately = Boolean(before.data && Date.parse(before.data.updated_at) > since), shop = toShop(settings.data);
  const wholesale = markets.data.some((m) => samePhone(m.phone, r.phone));
  return {
    name: firstName(r.name),
    products: products.data.map((p) => ({ id: p.id, name: p.name, price: wholesale ? p.wholesale_price : p.retail_price })),
    wholesale, areas: shop.areas, bank: Boolean(shop.bank.trim()), link: linksReady(),
    ...(r.page && { page: `${SITE}/order/${r.page}` }),
    ...(order && { before: { items: (order as Order).items.map(({ productId, qty }) => ({ productId, qty })), how: order.delivery?.how, area: order.delivery?.area, address: order.delivery?.address, place: order.delivery?.map, pay: order.delivery?.pay } satisfies Before }),
    ...(order && lately && { recent: { id: order.id, owed: balanceOf(order), pay: order.delivery?.pay, how: order.delivery?.how, stage: order.stage } }),
  };
}

/* The order page. Whoever has the link can open it, so it stops working when the chat ends or goes quiet for a day. */
const DAY = 23 * 36e5;
const lastWrote = (r: Row) => Math.max(0, ...(r.messages as ChatMessage[]).filter((m) => !m.out).map((m) => Date.parse(m.at)));
/** What the page needs to know, or why it is closed. */
export async function openPage(key: string) {
  if (!/^[0-9a-f-]{36}$/i.test(key)) return { state: "closed" as const };
  const { data: r, error } = await adminClient().from("requests").select("*").eq("page", key).maybeSingle();
  if (error) throw new Error("reading the order page");
  if (r?.status === "ordered") return { state: "ordered" as const };
  if (!r || r.status === "dismissed" || Date.now() - lastWrote(r) > DAY) return { state: "closed" as const };
  if (r.cart?.placed) return { state: "placed" as const };
  return { state: "open" as const, shop: await shopfront(r), cart: (r.cart ?? undefined) as Cart | undefined, r: r as Row };
}
export async function placeFromPage(key: string, order: PageOrder): Promise<"placed" | "closed" | "incomplete" | "price" | "busy"> {
  const now = await openPage(key);
  if (now.state !== "open") return now.state === "closed" ? "closed" : "placed";
  const step = fromPage(now.cart, order, now.shop);
  if (typeof step === "string") return step;
  const db = adminClient();
  // An answer may be on its way in the chat, so wait for it to finish.
  for (let n = 0; n < 12; n++) {
    const { data, error } = await db.rpc("place_from_page", { p_page: key, p_cart: step.cart });
    if (error) throw new Error(`placing from the page: ${error.code}`);
    const r = data[0] as Row | undefined;
    if (r) {
      after(async () => {
        const out = await sendAll({ sender: r.sender, phone: r.phone }, step.out);
        await db.rpc("move_request", { p_id: r.id, p_out: out });
        await tellOffice(r, step, now.shop, "order");
      });
      return "placed";
    }
    if ((await openPage(key)).state !== "open") return "placed";
    await wait(1000);
  }
  return "busy";
}

/** Never stops the customer getting their answer. */
async function tellOffice(r: Row, step: Step, shop: Shopfront, about: "order" | "person" | "receipt") {
  const db = adminClient(), c = step.cart, name = r.name || r.phone;
  const items = c.items.flatMap((i) => { const p = shop.products.find((x) => x.id === i.productId); return p ? [{ name: p.name, qty: i.qty, unitPrice: p.price, amount: i.qty * p.price }] : []; });
  const email = about === "order"
    ? orderWaiting({ name, items, missed: [], site: SITE, chat: r.id, fee: c.how === "delivery" ? c.area?.fee : undefined, where: c.how === "pickup" ? "They will collect it" : [c.area?.name, c.address].filter(Boolean).join(": "), pay: c.pay && PAY[c.pay] })
    : needsPerson({ name, about, total: items.length ? orderTotal(items) : 0, site: SITE, chat: r.id });
  const sent = await Promise.all((await officeTeam()).map((o) => send(o.email, email, { once: `whatsapp-${about}-${r.id}-${about === "order" ? c.round : 1}-${o.id}` })));
  if (sent.some(Boolean)) await db.from("requests").update({ notified_at: new Date().toISOString() }).eq("id", r.id);
}
