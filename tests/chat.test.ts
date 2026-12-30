import test from "node:test";
import assert from "node:assert/strict";
import type { Reading } from "../src/lib/ai.ts";
import { type Out, type Said, type Shopfront, firstName, needsReading, next, reminder, update } from "../src/lib/chat.ts";
import type { Cart } from "../src/lib/types.ts";
import { failures, incoming, payload } from "../src/lib/whatsapp.ts";

const shop: Shopfront = {
  name: "Ada", wholesale: false, bank: true, link: true,
  products: [["agege", "Agege Bread", 140], ["egg", "Egg Roll", 500], ["meat", "Meat Pie", 800]].map(([id, name, price]) => ({ id: id as string, name: name as string, price: price as number })),
  areas: [{ id: "centre", name: "City centre", places: "Old city", fee: 50 }, { id: "girne", name: "Girne", places: "", fee: 400 }],
};
const read = ({ text = "words", ...v }: Partial<Reading> & { text?: string }): Said => ({ text, reading: { party: "", channel: "direct", items: [], missed: [], wants: "none", ...v } });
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
  assert.deepEqual([needsReading({ items: [], asking: "agege" }, "12", shop), needsReading({ items: [] }, "12", shop), needsReading(place, "Flat 3, Blue Building", shop), needsReading(place, "how much is it?", shop), needsReading(place, "cancel", shop), needsReading(undefined, "Menu!", shop), needsReading(undefined, "Good evening", shop), needsReading(undefined, "Hi, 2 bread", shop)], [false, true, true, true, false, false, false, true]);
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

const areas = [{ id: "centre", name: "City centre", places: "Old city, Yenişehir", fee: 50 }, { id: "gonyeli", name: "Gönyeli, Near East Uni", places: "Gönyeli and Near East University (YDÜ)", fee: 120 }, { id: "girne", name: "Girne", places: "Kyrenia town", fee: 400 }];
const paid = { ...shop, areas }, free = { ...shop, areas: areas.map((a) => ({ ...a, fee: 0 })) };
/** Typed words the AI is not needed for. */
const type = (...t: string[]): Said[] => t.map((text) => ({ text }));
test("wanting something without a number is asked how many", () => {
  const one = play([read({ unsure: ["agege"], wants: "order" })]);
  assert.match(last(one).text, /Agege Bread[\s\S]*How many/); assert.equal(one.out.length, 1);
  const two = play([read({ items: [{ productId: "egg", qty: 1 }], unsure: ["agege", "meat"] }), ...type("2")]);
  assert.match(last(two).text, /Meat Pie[\s\S]*How many/);
  const done = next(two.cart, { pick: "q:meat:3" }, shop);
  assert.match(last(done).text, /1 × Egg Roll[\s\S]*2 × Agege Bread[\s\S]*3 × Meat Pie/); assert.equal(done.cart.asking, undefined);
});
test("free delivery never asks for an area or shows fees", () => {
  const start = play([read({ items: [{ productId: "agege", qty: 1 }] }), ...tap("checkout")], free);
  const q = next(start.cart, read({ wants: "delivery" }), free);
  assert.equal(q.out[0].text, "Delivery is free."); assert.match(last(q).text, /bring it to you, or will you collect/);
  const at = play(tap("delivery"), free, q.cart); assert.match(last(at).text, /^Delivery is free\. Where exactly/);
  const r = play([...type("Near east university \nLodgeman 22"), ...tap("pay:cash")], free, at.cart);
  assert.match(last(r).text, /Delivery to Gönyeli, Near East Uni: free[\s\S]*Lodgeman 22[\s\S]*Total: \*₺140\*/); assert.equal(next(r.cart, { pick: "place" }, free).tell, "order");
  // Somewhere we have never listed is free too, and a town alone is not enough to find them.
  const far = play(type("Famagusta"), free, at.cart); assert.match(last(far).text, /door number/);
  assert.match(last(play(type("Blue flats, door 4", "cash"), free, far.cart)).text, /Delivery: free\n\nBring it to: Famagusta, Blue flats, door 4/);
  assert.match(last(play(tap("a:else"), free, start.cart)).text, /Where exactly/);
  assert.match(last(next(undefined, { pick: "areas" }, free)).text, /^Delivery is free\. You can also collect/);
});
test("typed answers count like buttons", () => {
  const start = play([read({ items: [{ productId: "agege", qty: 1 }] }), ...type("ok")], paid);
  assert.match(last(start).text, /bring it to you/);
  assert.equal(play(type("I will collect", "cash", "yes"), paid, start.cart).tell, "order");
  assert.equal(play(type("pick up", "bank transfer"), paid, start.cart).cart.pay, "bank");
  const where = play(type("delivery please"), paid, start.cart); assert.match(last(where).text, /Choose your area/);
  const near = play(type("Near east university Lodgeman 22"), paid, where.cart); assert.deepEqual([near.cart.area?.id, near.cart.address], ["gonyeli", "Near east university Lodgeman 22"]); assert.match(last(near).text, /How would you like to pay/);
  assert.equal(play(type("Near east university Lodgeman 22"), paid, start.cart).cart.area?.id, "gonyeli");
  assert.match(last(play(type("gonyeli"), paid, where.cart)).text, /door number/);
  // Too wide to charge for, so they choose. A street named after a town is not that town.
  for (const t of ["Lefkoşa", "Girne Kapı 14"]) { const s = next(where.cart, read({ text: t }), paid); assert.equal(s.cart.area, undefined); assert.match(s.out[0].text, /closest area/); }
  assert.deepEqual([needsReading(start.cart, "how much is delivery", paid), needsReading(start.cart, "delivery?", paid), needsReading(start.cart, "bring it", paid)], [true, true, false]);
});
test("food we do not sell gets a clear no", () => assert.match(play([read({ missed: ["small chops"], wants: "menu" })]).out[0].text, /do not have small chops/));
test("one message can say everything", () => {
  const r = play([read({ items: [{ productId: "agege", qty: 2 }], how: "delivery", address: "Near East University, Lodgeman 22", pay: "cash", wants: "order" })], free); all.push(...r.out);
  assert.equal(r.out.length, 1); assert.match(last(r).text, /check your order[\s\S]*2 × Agege Bread[\s\S]*Near East Uni: free[\s\S]*Lodgeman 22[\s\S]*Cash/); assert.equal(next(r.cart, read({ wants: "yes" }), free).tell, "order");
  // What is missing is asked, and what we understood is shown.
  const half = play([read({ items: [{ productId: "agege", qty: 2 }], how: "pickup" })], free); assert.match(half.out[0].text, /so far[\s\S]*₺280/); assert.match(last(half).text, /like to pay/);
  // Said before choosing any food, and kept.
  const first = play([read({ how: "delivery", address: "Dorm 5, room 212", pay: "bank" })], free); assert.match(first.out[0].text, /noted/); assert.match(last(play([read({ items: [{ productId: "egg", qty: 1 }] }), { text: "yes" }], free, first.cart)).text, /Dorm 5, room 212[\s\S]*Bank transfer/);
  // A town alone is not enough to find them.
  const town = play([read({ items: [{ productId: "agege", qty: 1 }] }), ...tap("checkout"), read({ how: "delivery", address: "Lefkoşa" })], free); assert.match(last(town).text, /door number/); assert.equal(play([read({ address: "Lefkoşa, Blue flats 4" })], free, town.cart).cart.address, "Lefkoşa, Blue flats 4");
});
test("an order that was sent changes in place, and never leaves the office's list", () => {
  const sent = play([read({ items: [{ productId: "agege", qty: 2 }], how: "pickup", pay: "cash" }), ...tap("place")], free), say = (v: Partial<Reading>) => { const r = next(sent.cart, read(v), free); all.push(...r.out); return r; };
  const more = say({ items: [{ productId: "agege", qty: 1, more: true }] }); assert.deepEqual([more.status, more.tell, more.cart.placed, more.cart.round, more.cart.quote?.total], ["waiting", "order", true, 2, 420]); assert.match(more.out[0].text, /We have changed your order[\s\S]*3 × Agege/);
  assert.equal(say({ pay: "bank" }).cart.pay, "bank"); assert.match(say({ items: [{ productId: "agege", qty: 0 }] }).out[0].text, /leave nothing/); assert.match(say({ unsure: ["egg"] }).out[0].text, /How many Egg Roll/);
  for (const v of [{ wants: "time" }, { wants: "status" }, { wants: "thanks" }, { wants: "change" }, { asks: [{ productId: "egg", qty: 1 }] }, { wants: "hours" }] as Partial<Reading>[]) { const r = say(v); assert.deepEqual([r.status, r.cart.placed, r.tell], [undefined, true, undefined]); assert.ok(r.out[0].text); }
  assert.equal(say({ wants: "cancel" }).status, "dismissed"); assert.match(last(say({ address: "Dorm 5, room 212" })).text, /Dorm 5/);
});
test("questions are answered, then the chat goes on", () => {
  const at = play([read({ items: [{ productId: "agege", qty: 2 }] }), ...tap("checkout")], free), say = (v: Partial<Reading>) => next(at.cart, read(v), free);
  for (const [v, want] of [[{ wants: "time" }, /on its way/], [{ asks: [{ productId: "agege", qty: 5 }] }, /5 × Agege Bread: \*₺700\*/], [{ wants: "hours" }, /24 hours/], [{ wants: "payment" }, /cash/]] as [Partial<Reading>, RegExp][]) { const r = say(v); assert.match(r.out[0].text, want); assert.match(last(r).text, /bring it to you/); assert.deepEqual(r.cart.items, at.cart.items); }
  const both = next(undefined, read({ items: [{ productId: "agege", qty: 2 }], wants: "delivery" }), free); assert.match(both.out[0].text, /Delivery is free/); assert.match(last(both).text, /2 × Agege/);
  assert.match(last(next(undefined, read({ asks: [{ productId: "meat", qty: 1 }] }), free)).text, /Meat Pie\*, ₺800[\s\S]*How many/);
  const q = say({ wants: "question" }); assert.match(last(q).text, /Shall I ask someone/); assert.equal(next(q.cart, read({ wants: "yes" }), free).tell, "person"); assert.match(last(next(q.cart, read({ wants: "no" }), free)).text, /bring it to you/); assert.equal(needsReading(q.cart, "yes", free), true);
  assert.equal(next(undefined, read({ wants: "same" }), { ...free, before: { items: [{ productId: "agege", qty: 2 }], how: "delivery", address: "Blue flats, door 4", pay: "cash" } }).cart.quote?.total, 280);
});
test("asking whether we deliver somewhere is not an address", () => assert.equal(play([read({ text: "Do you deliver to Famagusta?", address: "Famagusta", wants: "delivery" })], free).cart.how, undefined));
test("a location says they want delivery", () => { const r = play([read({ items: [{ productId: "agege", qty: 1 }] }), { place: { lat: 35.2, lng: 33.3 } }], free); assert.equal(r.cart.how, "delivery"); assert.match(last(r).text, /Got your location/); });
test("a title is not a name", () => assert.deepEqual(["Dr", "Dr. Amaka Obi", "Mrs Bello", "Drew", "Lightt"].map(firstName), ["", "Amaka", "Bello", "Drew", "Lightt"]));
test("a reminder picks up where they stopped", () => {
  const r = play([read({ items: [{ productId: "agege", qty: 2 }] }), ...tap("checkout", "delivery")], free), note = reminder(r.cart, free); all.push(note);
  assert.match(note.text, /^Hi Ada! Your order is still here:\n2 × Agege Bread/); assert.match(last(next(r.cart, { pick: "resume" }, free)).text, /Where exactly/);
  assert.equal(next(r.cart, { pick: "cancel" }, free).status, "dismissed"); assert.deepEqual(next(r.cart, { pick: "clear" }, free).cart.items, []);
  const early = play(tap("p:agege"), free); assert.match(reminder(early.cart, free).text, /You were choosing Agege Bread/); assert.match(last(next(early.cart, { pick: "resume" }, free)).text, /How many/);
});
test("the new words fit in WhatsApp's limits too", () => { for (const o of all) { assert.ok(o.text.length <= (o.buttons || o.list || o.image || o.link ? 1024 : 4096)); for (const [, l] of o.buttons ?? []) assert.ok(l.length <= 20); } });
