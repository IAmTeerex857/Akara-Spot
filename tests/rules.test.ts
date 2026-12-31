import test from "node:test";
import assert from "node:assert/strict";
import { balanceOf, creditOf, figures, orderTotal, performance, statusOf, summarizeStops, whoOwes } from "../src/lib/calc.ts";
import { matchParty, parseMessage, splitOrders } from "../src/lib/parse.ts";
import { addDays, inPeriod, today } from "../src/lib/dates.ts";
import { PRODUCTS, seed } from "./fixtures/sample.ts";
import { orderWaiting, welcome, whoOwes as owedEmail } from "../src/lib/email/messages.ts";
import { render } from "../src/lib/email/template.ts";
import { compact, format, rateOf, readRates } from "../src/lib/money.ts";
import { draftOf, labelOf, messageText, needsYou, peopleIn } from "../src/lib/requests.ts";
import { incoming, signed } from "../src/lib/whatsapp.ts";
import { createHmac } from "node:crypto";
import { fromBachs, priceOf } from "../src/lib/bachs.ts";
import { cell, deliveriesCSV, ordersCSV } from "../src/lib/csv.ts";

const db = seed("2026-12-29");

test("order total is qty times unit price; 10 Agege Bread at wholesale", () => {
  const p = PRODUCTS[0];
  assert.equal(orderTotal([{ qty: 10, unitPrice: p.wholesalePrice }]), 10 * p.wholesalePrice);
  assert.ok(PRODUCTS.every((x) => x.wholesalePrice === Math.round(x.retailPrice * 0.8)));
});
test("money figures follow the PRD", () => {
  const f = figures(db);
  assert.equal(f.sales, db.orders.reduce((a, o) => a + o.total, 0));
  assert.equal(f.sales, f.received + f.outstanding);
  assert.equal(f.profit, f.received - db.expenses.reduce((a, e) => a + e.amount, 0));
  assert.equal(f.outstanding, db.orders.reduce((a, o) => a + balanceOf(o), 0));
  assert.ok(db.orders.every((o) => o.items.length > 0 && o.total === orderTotal(o.items)));
});
test("a pre-order is not a sale and not owed until it is delivered, but money paid early counts", () => {
  const o = (x: object) => ({ id: "o", createdAt: Date.parse("2026-12-29T10:00:00Z"), channel: "direct" as const, party: "Mimi", date: "2026-12-29", items: [], total: 140, payment: "pending" as const, payments: [], fee: 0, ...x });
  const at = (list: ReturnType<typeof o>[], day?: string) => { const f = figures({ orders: list, expenses: [] }, day ? (d) => d === day : undefined); return [f.sales, f.received, f.outstanding]; };
  assert.deepEqual(at([o({ pre: true }), o({})]), [140, 0, 140]);
  assert.deepEqual(at([o({ pre: true, payment: "paid", payments: [{ id: "p", amount: 140, date: "2026-12-30" }] })]), [0, 140, 0]);
  assert.deepEqual([statusOf(o({ pre: true, payment: "paid" })), statusOf(o({})), statusOf(o({ payment: "paid" }))], ["pre", "credit", "paid"]);
  assert.deepEqual([creditOf(o({ pre: true })), balanceOf(o({ pre: true }))], [0, 140]);
  assert.equal(whoOwes([o({ pre: true })], "2026-12-30").length, 0);
  // Typed in on the 29th as paid, for the 22nd: the money belongs to the 22nd. Paid later, it belongs to the day it came.
  const old = o({ date: "2026-12-22", payment: "paid", payments: [{ id: "p", amount: 140, date: "2026-12-29" }] }), late = o({ date: "2026-12-22", payment: "paid", payments: [{ id: "p", amount: 140, date: "2026-12-31" }] });
  assert.deepEqual([at([old], "2026-12-22")[1], at([old], "2026-12-29")[1], at([late], "2026-12-31")[1]], [140, 0, 140]);
});
test("payments lower what is owed", () => {
  const o = { total: 9600, payment: "pending" as const, payments: [] as { id: string; amount: number; date: string }[] };
  assert.equal(balanceOf(o), 9600);
  assert.equal(balanceOf({ ...o, payments: [{ id: "a", amount: 4000, date: "2026-12-29" }] }), 5600);
  assert.equal(balanceOf({ ...o, payment: "paid" }), 0);
});
test("a run of 3 stores with 2 ticked is 45 units, skipped units do not count", () => {
  const r = summarizeStops([
    { name: "A", delivered: true, items: { agege: 10, egg: 20 } },
    { name: "B", delivered: true, items: { fish: 15 } },
    { name: "C", delivered: false, items: { meat: 99 } },
  ]);
  assert.deepEqual([r.storesDelivered, r.storesPlanned, r.totalUnits], [2, 3, 45]);
  assert.equal(r.unitsByProduct.meat, undefined);
});
test("periods", () => {
  const now = "2026-12-29";
  assert.ok(inPeriod("2026-12-23", "week", now) && !inPeriod("2026-12-22", "week", now));
  assert.ok(inPeriod("2026-12-01", "month", now) && !inPeriod("2026-11-30", "month", now));
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  // Midnight in Cyprus is 22:00 UTC in winter and 21:00 in summer.
  assert.deepEqual(["2026-12-29T21:59:00Z", "2026-12-29T22:01:00Z", "2026-07-01T21:01:00Z"].map((t) => today(new Date(t))), ["2026-12-29", "2026-12-30", "2026-07-02"]);
  const t = performance(db.deliveries, "today", now);
  assert.equal(t.units, t.drivers.reduce((a, d) => a + d.units, 0));
  assert.ok(performance(db.deliveries, "all", now).runs > t.runs);
});
test("WhatsApp messages", () => {
  const p = (m: string) => parseMessage(m, db);
  const a = p("2 bread and 5 fish rolls, I'm Amaka");
  assert.equal(a.party, "Amaka");
  assert.deepEqual(a.items, [{ productId: "agege", qty: 2 }, { productId: "fish", qty: 5 }]);
  const b = p("Good morning, this is Mile 12 Market. Please send 40 agege bread, two dozen egg rolls and meat pie x 15");
  assert.equal(b.channel, "market");
  assert.equal(b.party, "Mile 12 Market, Stall 14");
  assert.deepEqual(b.items, [{ productId: "agege", qty: 40 }, { productId: "egg", qty: 24 }, { productId: "meat", qty: 15 }]);
  assert.deepEqual(p("three loaves of bread and a sausage roll pls").items, [{ productId: "agege", qty: 3 }, { productId: "sausage", qty: 1 }]);
  assert.equal(p("Bola Akinwale here, 6 meat pies").partyId, db.customers[1].id);
  assert.deepEqual(p("Do you open on Sunday?").items, []);
});
test("a name read by the AI links to a saved one only when it is certain", () => {
  const known = { customers: [{ id: "c1", name: "Ada" }], markets: [{ id: "m1", name: "Mile 12 Market, Stall 14" }, { id: "m2", name: "Oyingbo Market, Row B" }, { id: "m3", name: "Oyingbo Market, Row C" }] };
  assert.deepEqual(matchParty("mile 12", "direct", known), { party: "Mile 12 Market, Stall 14", partyId: "m1", channel: "market" });
  assert.deepEqual(matchParty("Oyingbo Market", "market", known), { party: "Oyingbo Market", channel: "market" });
  assert.equal(matchParty("oyingbo market, row c", "market", known).partyId, "m3");
  assert.equal(matchParty("ADA", "direct", known).partyId, "c1");
  assert.equal(matchParty("Adaeze", "direct", known).partyId, undefined);
  assert.equal(matchParty("", "direct", known).partyId, undefined);
});
test("CSV is quoted and formula-safe", () => {
  assert.equal(cell('Stall "14", Ketu'), '"Stall ""14"", Ketu"');
  assert.equal(cell("=SUM(A1)"), "'=SUM(A1)");
  assert.equal(ordersCSV(db).split("\r\n").length, db.orders.length + 1);
  assert.equal(deliveriesCSV(db).split("\r\n").length, 1 + db.deliveries.reduce((a, d) => a + d.stops.length, 0));
});

test("who owes: one line per buyer, part payments count, biggest first", () => {
  const o = (party: string, total: number, date: string, x = {}) => ({ party, total, date, payment: "pending" as const, payments: [], ...x });
  const list = whoOwes([
    o("Bola Stores", 5000, "2026-12-20"), o(" bola stores", 2000, "2026-12-28"),
    o("Mile 12", 9600, "2026-12-13", { partyId: "m1", payments: [{ id: "a", amount: 600, date: "2026-12-14" }] }), o("Mile 12 Market", 1000, "2026-12-29", { partyId: "m1" }),
    o("Amaka", 700, "2026-12-01", { payment: "paid" }),
  ], "2026-12-29");
  assert.deepEqual(list, [{ party: "Mile 12", owed: 10000, orders: 2, days: 16 }, { party: "Bola Stores", owed: 7000, orders: 2, days: 9 }]);
  assert.equal(render(owedEmail(list, "https://x.test"), "https://x.test").subject, "₺17,000 still owed to Akara Spot");
});
test("names cannot add code or extra lines to an email", () => {
  const m = render(welcome({ name: "<img/src=x>\nBcc: a@b.c", email: "a@b.co", role: "staff", link: "https://x.test/#t" }), "https://x.test");
  assert.ok(!m.html.includes("<img/src=x>") && !m.subject.includes("\n"));
});
test("amounts are kept in lira and shown in four currencies", () => {
  const at = "2026-12-29T18:09:01.000Z";
  const rates = readRates({ USD: { rate: 1 / 51.675, at }, GBP: { rate: 0, at }, NGN: { rate: 29, at }, EUR: { rate: 1, at } });
  assert.deepEqual(Object.keys(rates), ["USD", "NGN"]);
  assert.deepEqual([rateOf("TRY", {}), rateOf("GBP", rates), rateOf("NGN", rates)], [1, undefined, 29]);
  assert.deepEqual([format(5190), format(5190 * rateOf("USD", rates)!, "USD"), format(5190 * 29, "NGN")], ["₺5,190", "$100.44", "₦150,510"]);
  assert.deepEqual(readRates(null), {});
  assert.deepEqual([format(-0.001, "USD"), format(-12.5, "USD"), format(-0.2)], ["$0.00", "-$12.50", "₺0"]);
  assert.deepEqual([compact(1500), compact(2000), compact(500), compact(999_960), compact(0.5, "USD"), compact(20, "USD")], ["₺1.5k", "₺2k", "₺500", "₺1m", "$0.50", "$20"]);
});

/* WhatsApp */
const delivery = (messages: object[], number = "111") => ({ object: "whatsapp_business_account", entry: [{ id: "1", changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: number }, contacts: [{ profile: { name: "Ada" }, wa_id: "905330000001", user_id: "CY.1" }], messages } }] }] });
const said = (m: object) => ({ from: "905330000001", from_user_id: "CY.1", id: "wamid.1", timestamp: "1798567200", ...m });
test("only deliveries signed by Meta are accepted", () => {
  const raw = Buffer.from('{"a":"\u00e9"}'), good = `sha256=${createHmac("sha256", "s").update(raw).digest("hex")}`;
  assert.ok(signed(raw, good, "s"));
  assert.ok(!signed(raw, good, "other") && !signed(Buffer.from("{}"), good, "s") && !signed(raw, null, "s") && !signed(raw, "sha256=", "s"));
});
test("WhatsApp deliveries become plain messages", () => {
  const one = (m: object) => incoming(delivery([said(m)]), "111")[0];
  assert.deepEqual(one({ type: "text", text: { body: " 2 bread\u0000 " } }), { id: "wamid.1", sender: "CY.1", phone: "+905330000001", name: "Ada", kind: "text", text: "2 bread", at: new Date(1798567200000).toISOString(), more: {} });
  assert.equal(one({ type: "button", button: { text: "Yes" } }).text, "Yes");
  assert.equal(one({ type: "interactive", interactive: { type: "list_reply", list_reply: { id: "x", title: "Agege Bread" } } }).text, "Agege Bread");
  assert.equal(one({ type: "image", image: { caption: "this one", id: "9" } }).text, "this one");
  assert.deepEqual([one({ type: "audio", audio: { id: "9" } }).kind, one({ type: "audio", audio: {} }).text], ["audio", ""]);
  // Someone with a username and no phone number.
  assert.deepEqual([one({ type: "text", text: { body: "hi" }, from: undefined }).sender, one({ type: "text", text: { body: "hi" }, from: undefined }).phone], ["CY.1", ""]);
  assert.equal(one({ type: "reaction", reaction: { emoji: "x" } }), undefined);
  assert.equal(incoming(delivery([said({ type: "text", text: { body: "hi" } })], "222"), "111").length, 0);
  for (const junk of [null, {}, { entry: 5 }, { entry: [{ changes: [{ field: "messages" }] }] }, delivery([{ id: 5 }]), { entry: [{ changes: [{ field: "messages", value: { statuses: [{}] } }] }] }]) assert.deepEqual(incoming(junk), []);
});
test("a request becomes a draft order for the right person", () => {
  const r = { id: "r", sender: "s", createdAt: 0, phone: "+234 803 000 1111", name: "Ada", status: "waiting" as const, human: false, messages: [{ id: "1", kind: "text", text: "2 bread", at: "" }, { id: "2", kind: "audio", text: "", at: "" }] };
  const known = { customers: [], markets: [{ ...db.markets[0], phone: "0803 000 1111" }] };
  assert.equal(messageText(r), "2 bread\nVoice note");
  assert.deepEqual([draftOf(r, known).partyId, draftOf(r, known).channel, draftOf(r, known).items], [db.markets[0].id, "market", [{ productId: "agege", qty: 2 }]]);
  assert.equal(draftOf({ ...r, phone: "" }, known).party, "Ada");
});
test("the owner's email about a WhatsApp order", () => {
  const e = render(orderWaiting({ name: "Ada <b>\nBcc: x@y.z", items: [{ name: "Agege Bread", qty: 3, amount: 420 }, { name: "Fish Roll", qty: 5, amount: 2000 }], missed: ["small chops"], site: "https://x.test" }), "https://x.test");
  assert.equal(e.subject, "New WhatsApp order from Ada <b> Bcc: x@y.z, ₺2,420");
  assert.ok(e.html.includes("https://x.test/whatsapp") && e.html.includes("small chops") && !e.html.includes("<b>"));
  assert.ok(e.text.includes("Agege Bread: ₺420 (Quantity 3)"));
});

test("a payment link asks for the right amount", () => {
  assert.deepEqual(priceOf(420, 51.675, 1498.75), { naira: 12182, pricing: { currency: "NGN", amount: "12182.00", currency_options: { USD: "8.13" } } });
  assert.deepEqual(priceOf(50, 50, 1500), { naira: 1500, pricing: { currency: "NGN", amount: "1500.00", currency_options: { USD: "1.00" } } });
  assert.equal("currency_options" in priceOf(20, 50, 1500).pricing, false);
});
test("only payments signed by Bachs count", () => {
  const now = 1_798_567_200_000, t = now / 1000, raw = '{"a":1}', v = (s: string, at = t) => createHmac("sha256", s).update(`${at}.${raw}`).digest("hex");
  assert.ok(fromBachs(raw, `t=${t},v1=${v("s")}`, "s", now) && fromBachs(raw, `t=${t},v1=${v("old")},v1=${v("s")}`, "s", now));
  for (const h of [null, "", `t=${t}`, `t=${t},v1=${v("x")}`, `t=${t},v1=`, `v1=${v("s")}`, `t=${t - 301},v1=${v("s", t - 301)}`, `t=${t + 1},v1=${v("s")}`]) assert.ok(!fromBachs(raw, h, "s", now));
  assert.ok(!fromBachs('{"a":2}', `t=${t},v1=${v("s")}`, "s", now));
});

test("a paste with an order on each line", () => {
  const t = (s: string) => splitOrders(s).map((o) => [o.name, o.text]);
  assert.deepEqual(t("2 bread for Amaka\n\n 3 meat pies \r\n5 fish rolls"), [["", "2 bread for Amaka"], ["", "3 meat pies"], ["", "5 fish rolls"]]);
  assert.deepEqual(t("1. 2 bread\n2) 3 pies\n- 12 egg rolls"), [["", "2 bread"], ["", "3 pies"], ["", "12 egg rolls"]]);
  // Copied straight from WhatsApp, on Android, iPhone and the web.
  assert.deepEqual(t("[30/12, 14:02] Amaka: 2 bread\nand 1 egg roll\n[30/12, 14:03] Amaka: make it 3 bread\n[30/12, 14:05] +90 533 000 00 00: 5 pies"), [["Amaka", "2 bread\nand 1 egg roll\nmake it 3 bread"], ["", "5 pies"]]);
  assert.deepEqual(t("[30/12/2026, 14:02:11] Bola: 2 bread\n[2:05 PM, 12/30/2026] Chidi O: 4 pies"), [["Bola", "2 bread"], ["Chidi O", "4 pies"]]);
  assert.deepEqual(t(" \n "), []);
});

test("chats are grouped by person, with a label for where they stand", () => {
  const now = Date.parse("2026-12-30T12:00:00Z"), msg = (min: number, out = false) => ({ id: String(min), kind: "text", text: "hi", at: new Date(now - min * 6e4).toISOString(), ...(out && { out }) });
  const r = (v: object) => ({ id: "r", sender: "a", phone: "", name: "Ada", createdAt: 1, status: "chatting", human: false, messages: [msg(5)], ...v }) as Parameters<typeof labelOf>[0];
  const is = (v: object) => labelOf(r(v), now).text, basket = { items: [{ productId: "agege", qty: 1 }] };
  assert.deepEqual([is({}), is({ cart: basket, messages: [msg(70)] }), is({ messages: [msg(70)] }), is({ status: "ordered" }), is({ status: "dismissed" })], ["Still choosing", "Stopped halfway", "Went quiet", "Ordered", "Set aside"]);
  assert.deepEqual([is({ status: "waiting", cart: { ...basket, placed: true } }), is({ status: "waiting", human: true, cart: { ...basket, need: "person" } }), is({ status: "waiting", human: true, cart: { items: [], need: "receipt" } }), is({ status: "waiting", human: true, cart: basket, messages: [msg(9), msg(5, true)] }), is({ status: "waiting" })], ["New order", "Needs a person", "Sent a receipt", "You answered", "New message"]);
  // An order still needs approving after someone has written to them.
  assert.ok(needsYou(r({ status: "waiting", human: true, cart: { ...basket, placed: true }, messages: [msg(5, true)] }))); assert.ok(!needsYou(r({})));
  const p = peopleIn([r({ id: "new", createdAt: 3, messages: [msg(1)], status: "ordered" }), r({ id: "open", createdAt: 2 }), r({ id: "b", sender: "b", messages: [msg(2)] })]);
  assert.deepEqual([p.length, p[0].sender, p[1].now.id, p[1].chats.map((c) => c.id)], [2, "b", "open", ["open", "new"]]);
});
