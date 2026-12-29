import test from "node:test";
import assert from "node:assert/strict";
import type { Reading } from "../src/lib/ai.ts";
import { type Out, type Said, type Shopfront, needsReading, next, update } from "../src/lib/chat.ts";
import type { Cart } from "../src/lib/types.ts";
import { failures, incoming, payload } from "../src/lib/whatsapp.ts";

const shop: Shopfront = {
  name: "Ada", wholesale: false, bank: true, link: true,
  products: [["agege", "Agege Bread", 140], ["egg", "Egg Roll", 500], ["meat", "Meat Pie", 800]].map(([id, name, price]) => ({ id: id as string, name: name as string, price: price as number })),
  areas: [{ id: "centre", name: "City centre", places: "Old city", fee: 50 }, { id: "girne", name: "Girne", places: "", fee: 400 }],
};
const read = (v: Partial<Reading>): Said => ({ text: "words", reading: { party: "", channel: "direct", items: [], missed: [], wants: "none", ...v } });
const all: Out[] = [];
/** Plays a whole chat and returns the last step. */
const play = (said: Said[], s = shop, start?: Cart) => { let cart = start, step!: ReturnType<typeof next>; for (const x of said) { step = next(cart, x, s); cart = step.cart; all.push(...step.out); } return step; };
const last = (s: ReturnType<typeof next>) => s.out.at(-1)!;
const tap = (...ids: string[]): Said[] => ids.map((pick) => ({ pick }));

test("a chat with buttons ends in an order at the price they saw", () => {
  const r = play([read({ wants: "hello" }), ...tap("menu", "p:agege", "q:agege:2", "menu", "p:meat"), { text: "4 pls" }, ...tap("checkout", "delivery", "a:centre"), { text: "Flat 3, Blue Building, near the park" }, ...tap("pay:cash")]);
  assert.match(last(r).text, /2 × Agege Bread: ₺280\n4 × Meat Pie: ₺3,200[\s\S]*City centre: ₺50[\s\S]*Flat 3, Blue Building[\s\S]*Cash[\s\S]*Total: \*₺3,530\*/);
  assert.deepEqual([r.cart.quote?.total, r.tell, r.status], [3530, undefined, "chatting"]);
  const placed = next(r.cart, { pick: "place" }, shop);
  assert.deepEqual([placed.status, placed.tell, placed.cart.placed, placed.cart.round], ["waiting", "order", true, 1]);
  // A second tap does not order again.
  const again = next(placed.cart, { pick: "place" }, shop);
  assert.deepEqual([again.tell, again.status], [undefined, undefined]);
  // Changing it brings it back, keeps the address, and announces the next one.
  const changed = play(tap("change", "p:agege", "q:agege:1", "checkout", "pay:bank", "place"), shop, placed.cart);
  assert.deepEqual([changed.cart.round, changed.cart.address, changed.cart.quote?.total], [2, "Flat 3, Blue Building, near the park", 3390]);
  assert.equal(next(placed.cart, { pick: "cancel" }, shop).status, "dismissed");
});
test("a new price is shown before the order is taken", () => {
  const r = play([read({ items: [{ productId: "agege", qty: 2 }] }), ...tap("checkout", "pickup", "pay:cash")]);
  assert.equal(r.cart.quote?.total, 280);
  const dearer = { ...shop, products: shop.products.map((p) => ({ ...p, price: p.price + 10 })) };
  const s = next(r.cart, { pick: "place" }, dearer);
  assert.deepEqual([s.tell, s.cart.quote?.total, s.out.length], [undefined, 300, 2]);
  assert.equal(next(s.cart, { pick: "place" }, dearer).tell, "order");
});
test("nothing is ordered until every question is answered", () => {
  for (const steps of [[], ["checkout"], ["checkout", "delivery"], ["checkout", "delivery", "a:centre"], ["checkout", "delivery", "a:centre", "pay:cash"], ["checkout", "pickup"], ["pay:link"], ["a:nowhere"], ["q:agege:-5"], ["q:agege:9999"], ["p:cake"], ["pay:gold"]])
    assert.equal(play([read({ items: [{ productId: "agege", qty: 2 }] }), ...tap(...steps, "place")]).tell, undefined, steps.join());
  assert.equal(play(tap("place")).tell, undefined);
});
test("typed messages change the basket", () => {
  const start: Cart = { items: [{ productId: "agege", qty: 2 }] };
  const items = (v: Reading["items"]) => next(start, read({ items: v }), shop).cart.items;
  assert.deepEqual(items([{ productId: "agege", qty: 3, more: true }]), [{ productId: "agege", qty: 5 }]);
  assert.deepEqual(items([{ productId: "agege", qty: 3 }, { productId: "egg", qty: 1 }]), [{ productId: "agege", qty: 3 }, { productId: "egg", qty: 1 }]);
  assert.deepEqual(items([{ productId: "agege", qty: 0 }]), []);
  assert.match(next(undefined, read({ items: [{ productId: "egg", qty: 1 }], missed: ["small chops"] }), shop).out[0].text, /small chops/);
});
test("a pin still asks for the door, and a new area asks for a new address", () => {
  const r = play([read({ items: [{ productId: "egg", qty: 1 }] }), ...tap("checkout", "delivery", "a:centre"), { place: { lat: 35.18, lng: 33.36, label: "" } }]);
  assert.match(last(r).text, /door number/);
  const done = next(r.cart, { text: "Block B, door 4" }, shop);
  assert.deepEqual([done.cart.address, done.cart.place, last(done).text], ["Block B, door 4", { lat: 35.18, lng: 33.36 }, "How would you like to pay?"]);
  const moved = next(done.cart, { pick: "a:girne" }, shop).cart;
  assert.deepEqual([moved.address, moved.place, moved.area?.fee], [undefined, undefined, 400]);
});
test("a person takes over when the helper should not decide", () => {
  const cases: [Said[], Cart["need"]][] = [
    [tap("person"), "person"], [[{ text: "Agent" }], "person"], [[read({ wants: "person" })], "person"],
    [[read({ channel: "market", items: [{ productId: "agege", qty: 40 }] })], "market"], [[read({ items: [{ productId: "agege", qty: 2000 }] })], "market"],
    [[read({ items: [{ productId: "agege", qty: 1 }] }), ...tap("checkout", "delivery", "a:else")], "area"],
  ];
  for (const [said, need] of cases) { const r = play(said); assert.deepEqual([r.cart.need, r.human, r.status, r.tell], [need, true, "waiting", "person"]); }
  assert.equal(play([read({ channel: "market", items: [{ productId: "agege", qty: 40 }] })], { ...shop, wholesale: true }).human, undefined);
});
test("receipts only count for an unpaid bank order", () => {
  const photo: Said = { kind: "image", text: "" }, recent = { id: "o1", owed: 280, pay: "bank" as const };
  const r = next(undefined, photo, { ...shop, recent });
  assert.deepEqual([r.tell, r.cart.order, r.human], ["receipt", "o1", true]);
  for (const s of [shop, { ...shop, recent: { ...recent, owed: 0 } }, { ...shop, recent: { ...recent, pay: "cash" as const } }]) assert.equal(next(undefined, photo, s).tell, undefined);
  assert.match(next(undefined, { kind: "audio", text: "" }, shop).out[0].text, /voice notes/);
});
test("questions get fixed answers, and the order carries on", () => {
  const c: Cart = { items: [{ productId: "agege", qty: 2 }] };
  assert.match(next(undefined, read({ wants: "hours" }), shop).out[0].text, /24 hours/);
  const r = next(c, read({ wants: "place" }), shop);
  assert.ok(/Girne Kap/.test(r.out[0].text) && /so far/.test(last(r).text) && r.cart.items.length === 1);
  assert.match(next(undefined, read({ wants: "delivery" }), shop).out[0].text, /Girne: \*₺400\*/);
  assert.match(next(undefined, read({ wants: "payment" }), { ...shop, bank: false }).out[0].text, /cash or an online payment link/);
  assert.equal(next(undefined, read({ wants: "thanks" }), shop).status, "dismissed");
  assert.match(next(undefined, read({ wants: "status" }), { ...shop, recent: { id: "o", owed: 0, how: "pickup", stage: "sent" } }).out[0].text, /ready to collect/);
  const twice = play([read({ wants: "hello" }), read({}), read({})]);
  assert.match(last(twice).text, /someone from Akara Spot/);
  assert.equal(play([read({ wants: "hello" }), read({}), read({ wants: "hello" }), read({})]).cart.misses, 1);
});
test("the AI is only asked when the words are not enough", () => {
  const place: Cart = { items: [{ productId: "agege", qty: 2 }], checkout: true, how: "delivery", area: shop.areas[0] };
  assert.deepEqual([needsReading({ items: [], asking: "agege" }, "12"), needsReading({ items: [] }, "12"), needsReading(place, "Flat 3, Blue Building"), needsReading(place, "how much is it?"), needsReading(place, "cancel"), needsReading(undefined, "Menu!"), needsReading(undefined, "Good evening"), needsReading(undefined, "Hi, 2 bread")], [false, true, false, true, false, false, false, true]);
  assert.match(next(undefined, { text: "Hello" }, shop).out[0].text, /Welcome/);
});
test("updates say what is owed and how to pay it", () => {
  const o = { total: 330, fee: 50, owed: 330, items: [{ name: "Agege Bread", qty: 2 }], how: "delivery" as const };
  const say = (...a: Parameters<typeof update>) => { const m = update(...a); all.push(m); return m; };
  assert.match(say("confirmed", { ...o, pay: "bank" }, { naira: "₦9,570", bank: "Test Bank 123" }).text, /₺330\*, which is \*₦9,570[\s\S]*Test Bank 123[\s\S]*receipt/);
  assert.equal(say("confirmed", { ...o, pay: "link" }, { naira: "₦9,570", url: "https://checkout.bachs.io/pay/x" }).link?.url, "https://checkout.bachs.io/pay/x");
  assert.match(say("confirmed", { ...o, pay: "bank" }).text, /shortly/);
  assert.match(say("confirmed", { ...o, owed: 0, pay: "bank" }, { naira: "x", bank: "y" }).text, /already paid/);
  assert.match(say("sent", { ...o, pay: "cash" }).text, /₺330\* in cash ready/);
  assert.match(say("sent", { ...o, how: "pickup", owed: 0 }).text, /is ready\. Collect/);
});
test("taps, pins and files keep what is needed", () => {
  const one = (m: object) => incoming({ entry: [{ changes: [{ field: "messages", value: { contacts: [], messages: [{ from: "905330000001", id: "w", timestamp: "1798567200", ...m }] } }] }] })[0];
  assert.deepEqual(one({ type: "interactive", interactive: { type: "list_reply", list_reply: { id: "p:agege", title: "Agege Bread" } } }).more, { pick: "p:agege" });
  const pin = one({ type: "location", location: { latitude: 35.18, longitude: 33.36, name: "Cafe", address: "Street 1" } });
  assert.deepEqual([pin.more, pin.text], [{ place: { lat: 35.18, lng: 33.36 } }, "Cafe, Street 1"]);
  assert.deepEqual([one({ type: "image", image: { id: "123" } }).more, one({ type: "image", image: { id: "../me" } }).more, one({ type: "location", location: { latitude: 900, longitude: 1 } }).more], [{ media: "123" }, {}, {}]);
  assert.deepEqual(failures({ entry: [{ changes: [{ field: "messages", value: { statuses: [{ id: "a", status: "failed", errors: [{ code: 131047 }] }, { id: "b", status: "read" }] } }] }] }), [{ id: "a", code: "131047" }]);
});
test("every message fits what WhatsApp allows", () => {
  // Everything the tests above sent, and the longest version of each.
  const long: Shopfront = { ...shop, name: "x".repeat(20), areas: Array.from({ length: 9 }, (_, i) => ({ id: `a${i}`, name: "n".repeat(24), places: "p".repeat(60), fee: 100_000 })) };
  play([read({ wants: "hello" }), read({ wants: "delivery" }), read({ wants: "place" }), read({ items: shop.products.map((p) => ({ productId: p.id, qty: 500 })) }), ...tap("checkout", "delivery", "a:a1"), { text: "s".repeat(4000) }, ...tap("pay:bank")], long);
  assert.ok(all.length > 60);
  for (const o of all) {
    const p = payload(o, "https://akaraspot.xyz") as { type: string; interactive?: { type: string; action: { buttons?: { reply: { id: string; title: string } }[]; sections?: { rows: { id: string; title: string; description?: string }[] }[]; parameters?: { display_text: string } } } };
    assert.ok(o.text && o.text.length <= (p.type === "text" || p.interactive?.type === "list" ? 4096 : 1024), `${o.text.length} ${o.text.slice(0, 40)}`);
    assert.ok((o.footer?.length ?? 0) <= 60, o.footer);
    const b = p.interactive?.action.buttons ?? [], rows = p.interactive?.action.sections?.flatMap((s) => s.rows) ?? [];
    assert.ok(b.length <= 3 && new Set(b.map((x) => x.reply.title)).size === b.length && b.every((x) => x.reply.title.length <= 20 && x.reply.id.length <= 256), JSON.stringify(b));
    assert.ok(rows.length <= 10 && rows.every((r) => r.title.length <= 24 && (r.description?.length ?? 0) <= 72), JSON.stringify(rows));
    assert.ok((o.list?.button.length ?? 0) <= 20 && (o.link?.label.length ?? 0) <= 20);
  }
});
