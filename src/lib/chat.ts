import type { Reading } from "./ai.ts";
import { orderTotal } from "./calc.ts";
import { lira } from "./money.ts";
import type { Area, Cart, PayBy, Stage } from "./types.ts";

/* What the WhatsApp helper says next. Nothing here sends or saves anything, and every word is written here: the AI only reads, it never answers a customer. */

export const ADDRESS = "Şht. Aytekin Zekai Sk. No 14, Girne Kapı, Lefkoşa";
export const MAP = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent("Şehit Aytekin Zekai Sokak 14, Lefkoşa")}`;
const HOURS = "We are open 24 hours, every day.";
const MOST = 500;

/** One message to send. WhatsApp allows 3 buttons, or a list of 10 rows. */
export interface Out {
  text: string;
  footer?: string;
  image?: string;
  buttons?: [id: string, label: string][];
  list?: { button: string; rows: { id: string; title: string; note?: string }[] };
  /** Adds WhatsApp's own "Send location" button. */
  askPlace?: boolean;
  link?: { label: string; url: string };
}
/** An order of theirs from the last few days. */
export interface Recent { id: string; owed: number; pay?: PayBy; how?: "delivery" | "pickup"; stage?: Stage }
export interface Shopfront {
  name: string;
  /** At the prices this person pays. */
  products: { id: string; name: string; price: number }[];
  wholesale: boolean;
  areas: Area[];
  /** Ways to pay that are set up. */
  bank: boolean;
  link: boolean;
  recent?: Recent;
}
export interface Said {
  pick?: string;
  text?: string;
  kind?: string;
  place?: { lat: number; lng: number; label?: string };
  reading?: Reading;
}
export interface Step {
  cart: Cart;
  out: Out[];
  status?: "chatting" | "waiting" | "dismissed";
  human?: true;
  /** Email the owners. */
  tell?: "order" | "person" | "receipt";
}

const MENU: [string, string] = ["menu", "See menu"], PERSON: [string, string] = ["person", "Talk to us"], AREAS: [string, string] = ["areas", "Delivery areas"];
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
export const PAY: Record<PayBy, string> = { cash: "Cash", bank: "Bank transfer in naira", link: "Online payment link" };

/* The basket */
const lines = (c: Cart, s: Shopfront) => c.items.flatMap((i) => { const p = s.products.find((x) => x.id === i.productId); return p ? [{ ...i, name: p.name, unitPrice: p.price }] : []; });
const feeOf = (c: Cart) => (c.how === "delivery" ? (c.area?.fee ?? 0) : 0);
export const totalOf = (c: Cart, s: Shopfront) => orderTotal(lines(c, s)) + feeOf(c);
const basket = (c: Cart, s: Shopfront) => lines(c, s).map((l) => `${l.qty} × ${l.name}: ${lira(l.qty * l.unitPrice)}`).join("\n");
const put = (c: Cart, id: string, qty: number): Cart => {
  const { asking: _, ...rest } = c;
  const others = c.items.filter((i) => i.productId !== id);
  return { ...rest, items: qty > 0 ? (c.items.some((i) => i.productId === id) ? c.items.map((i) => (i.productId === id ? { ...i, qty } : i)) : [...others, { productId: id, qty }]) : others };
};

/* Questions */
const welcome = (s: Shopfront): Out => ({
  image: "welcome",
  text: `Welcome to *Akara Spot*${s.name ? `, ${s.name}` : ""}! Nigerian bread, pies and rolls in Lefkoşa, open 24 hours.\n\nTap *See menu*, or just type what you want, like _2 agege bread and 3 meat pies_.`,
  footer: "Automatic helper. Tap Talk to us for a person",
  buttons: [MENU, AREAS, PERSON],
});
const menu = (s: Shopfront): Out => ({
  text: "Here is our menu. Choose one and tell us how many. You can add more after.",
  list: { button: "Choose", rows: s.products.slice(0, 10).map((p) => ({ id: `p:${p.id}`, title: cut(p.name, 24), note: `${lira(p.price)} each` })) },
});
const howMany = (id: string, s: Shopfront): Out => {
  const p = s.products.find((x) => x.id === id)!;
  return { image: id, text: `*${p.name}*, ${lira(p.price)} each.\n\nHow many would you like? Tap a number, or type any other.`, footer: "The picture is only a guide", buttons: [1, 2, 3].map((n) => [`q:${id}:${n}`, String(n)]) };
};
const summary = (c: Cart, s: Shopfront): Out => ({ text: `*Your order so far*\n${basket(c, s)}\n\nTotal: *${lira(orderTotal(lines(c, s)))}*${s.wholesale ? " at wholesale prices" : ""}`, buttons: [["checkout", "Continue"], ["menu", "Add more"], ["clear", "Start again"]] });
const areaList = (s: Shopfront) => s.areas.map((a) => `• ${a.name}: *${lira(a.fee)}*${a.places ? ` (${a.places})` : ""}`).join("\n");
const review = (c: Cart, s: Shopfront): Out => ({
  text: [
    `*Please check your order*\n${basket(c, s)}`,
    c.how === "delivery" ? `Delivery to ${c.area!.name}: ${lira(feeOf(c))}` : `Collect from: ${ADDRESS}`,
    ...(c.how === "delivery" ? [`Bring it to: ${cut(c.address!, 300)}`] : []),
    `Payment: ${PAY[c.pay!]}`,
    `Total: *${lira(totalOf(c, s))}*`,
  ].join("\n\n"),
  buttons: [["place", "Send order"], ["change", "Change it"], ["cancel", "Cancel"]],
});
const ready = (c: Cart, s: Shopfront) => Boolean(c.checkout && !c.asking && lines(c, s).length && c.how && c.pay && (c.how === "pickup" || (c.area && c.address && !c.door)));
/** Whatever is still missing, in order. */
function ask(c: Cart, s: Shopfront): Out {
  if (c.asking) return howMany(c.asking, s);
  if (!lines(c, s).length) return menu(s);
  if (!c.checkout) return summary(c, s);
  if (!c.how) return { text: "Should we bring it to you, or will you collect it?", buttons: [["delivery", "Delivery"], ["pickup", "I will collect"]] };
  if (c.how === "delivery") {
    if (!c.area) return { text: "Where in Northern Cyprus are you? Choose your area to see the delivery fee.", list: { button: "Choose area", rows: [...s.areas.slice(0, 9).map((a) => ({ id: `a:${a.id}`, title: cut(a.name, 24), note: cut([lira(a.fee), a.places].filter(Boolean).join(". "), 72) })), { id: "a:else", title: "Somewhere else", note: "We will tell you if we can come, and the fee" }] } };
    if (c.door) return { text: "Got your location. What is the building name, floor and door number? Add anything that helps us find you." };
    if (!c.address) return { askPlace: true, text: "Where exactly should we bring it? Type the street, building and door number, or tap below to send your location." };
  }
  if (!c.pay) return { text: "How would you like to pay?", buttons: [["pay:cash", c.how === "pickup" ? "Cash when I collect" : "Cash on delivery"], ...(s.bank ? [["pay:bank", "Bank transfer (₦)"] as [string, string]] : []), ...(s.link ? [["pay:link", "Pay online"] as [string, string]] : [])] };
  return review(c, s);
}
const HELD: Out = { text: "We have your order and someone is checking it. We will confirm it here soon.", buttons: [["change", "Change it"], ["cancel", "Cancel order"], PERSON] };
const SENT: Record<Stage, string> = { confirmed: "Your order is confirmed and we are getting it ready.", sent: "Your order is on its way.", done: "Your last order has been delivered." };
const progress = (r: Recent) => (r.stage === "sent" && r.how === "pickup" ? "Your order is ready to collect." : r.stage === "done" && r.how === "pickup" ? "You have collected your last order." : SENT[r.stage ?? "confirmed"]);

const EMPTY: Cart = { items: [] };
const NUMBER: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, "a dozen": 12, dozen: 12, "half dozen": 6, twenty: 20 };
const numberIn = (t: string) => { const w = t.toLowerCase().replace(/[.!]|\b(pls|please|pcs|pieces|loaves|only)\b/g, "").trim(); return /^\d{1,4}$/.test(w) ? Number(w) : NUMBER[w]; };
const COMMANDS: [RegExp, string][] = [
  [/^(see )?(the )?(menu|prices?|price list)$/, "menu"], [/^(start again|restart|start over)$/, "clear"], [/^(cancel|cancel (it|order|my order))$/, "cancel"],
  [/^(human|person|agent|staff|talk to (us|someone|a person|a human)|customer (care|service))$/, "person"], [/^(checkout|continue|that'?s all|that is all|done)$/, "checkout"], [/^(delivery areas?|delivery fees?)$/, "areas"],
  [/^(hi+|hello|hey|start|good (morning|afternoon|evening|day))( (there|akara spot|please))?$/, "hello"],
];
const command = (t: string) => COMMANDS.find(([r]) => r.test(t.toLowerCase().replace(/[.!?]/g, "").trim()))?.[1];
/** An address is taken as typed, unless it is plainly a question. */
const wantsAddress = (c: Cart) => Boolean(c.checkout && c.how === "delivery" && c.area && (c.door || !c.address) && !c.asking && !c.placed);
/** Whether the AI has to read this, or the words are enough. */
export function needsReading(cart: Cart | undefined, text: string) {
  const c = cart ?? EMPTY;
  if (command(text) || (c.asking && numberIn(text) !== undefined)) return false;
  return !(wantsAddress(c) && text.trim().length >= 4 && !text.includes("?"));
}

export function next(was: Cart | undefined, said: Said, s: Shopfront): Step {
  const c: Cart = { ...(was ?? EMPTY), misses: 0 };
  const fresh = !was;
  // The total they are shown last is the one they agree to.
  const go = (cart: Cart, ...before: Out[]): Step => ({ cart: ready(cart, s) ? quoteOf(cart, s) : cart, out: [...before, ask(cart, s)], status: "chatting" });
  const say = (text: string, cart = c): Step => (cart.items.length || cart.asking ? go(cart, { text }) : { cart, out: [{ text, buttons: [MENU, PERSON] }], status: "chatting" });
  const person = (need: NonNullable<Cart["need"]>, text = "Someone from Akara Spot will answer you here as soon as they can. You can keep writing.", cart = c): Step => ({ cart: { ...cart, need }, out: [{ text }], status: "waiting", human: true, tell: "person" });
  const bye = (text: string): Step => ({ cart: { ...c, placed: false }, out: [{ text }], status: "dismissed" });

  if (said.place) {
    const cart: Cart = { ...c, place: { lat: said.place.lat, lng: said.place.lng }, address: said.place.label || undefined, door: true };
    if (c.placed) return { cart: c, out: [HELD] };
    return c.items.length ? go(c.checkout && c.how === "delivery" ? cart : c) : say("Thank you for the location. What would you like to order?");
  }
  if (said.kind && !said.text && !said.pick) {
    if (["image", "document"].includes(said.kind) && s.recent?.pay === "bank" && s.recent.owed > 0)
      return { cart: { ...c, need: "receipt", order: s.recent.id }, out: [{ text: "Thank you, we have your receipt. We will check that the money has arrived and tell you here." }], status: "waiting", human: true, tell: "receipt" };
    const text = said.kind === "audio" ? "Sorry, I cannot listen to voice notes. Please type what you want, or talk to us." : "Sorry, I can only read typed messages. Please type what you want, or talk to us.";
    return c.placed ? { cart: c, out: [HELD] } : { cart: c, out: [{ text, buttons: [MENU, PERSON] }], status: "chatting" };
  }

  const text = said.text?.trim() ?? "";
  const pick = said.pick ?? command(text);
  if (pick) {
    if (pick === "person") return person("person");
    if (c.placed) {
      if (pick === "change") return go({ ...c, placed: false, checkout: false, pay: undefined });
      if (pick === "cancel") return bye("Your order is cancelled. Write to us any time you want to order again.");
      return { cart: c, out: [HELD] };
    }
    if (pick === "hello") return c.items.length || c.asking ? go(c) : { cart: c, out: [welcome(s)], status: "chatting" };
    if (pick === "menu") return { cart: { ...c, asking: undefined, checkout: false }, out: [menu(s)], status: "chatting" };
    if (pick === "areas") return { cart: c, out: [{ text: `*Delivery fees*\n${cut(areaList(s), 800)}\n\nSomewhere else? Tap Talk to us. You can also collect from ${ADDRESS}, at any hour.`, buttons: c.items.length ? [["checkout", "Continue"], MENU, PERSON] : [MENU, PERSON] }], status: "chatting" };
    // Buttons on an older message, after the order went through.
    if (!c.items.length && !c.asking && ["place", "change", "cancel"].includes(pick)) return s.recent && s.recent.stage !== "done" ? { cart: c, out: [{ text: `${progress(s.recent)} To change anything, talk to us.`, buttons: [PERSON, MENU] }], status: "chatting" } : go(c);
    const [kind, id, n] = pick.split(":");
    if (kind === "p" && s.products.some((p) => p.id === id)) return go({ ...c, asking: id, checkout: false });
    if (kind === "q" && s.products.some((p) => p.id === id) && Number(n) > 0 && Number(n) <= MOST) return go(put(c, id, Number(n)));
    if (pick === "clear") return { cart: EMPTY, out: [menu(s)], status: "chatting" };
    if (pick === "cancel") return bye("No problem, nothing was ordered. Write to us any time.");
    if (!lines(c, s).length) return go(c);
    if (pick === "checkout") return go({ ...c, asking: undefined, checkout: true });
    if (pick === "change") return go({ ...c, checkout: false, pay: undefined });
    if (pick === "pickup" || pick === "delivery") return go({ ...c, checkout: true, how: pick, pay: c.how === pick ? c.pay : undefined });
    if (pick === "a:else") return person("area", "Please send your location or full address here. Someone will tell you whether we can bring it, and what it costs.", { ...c, checkout: true, how: "delivery", area: undefined });
    const area = kind === "a" && s.areas.find((a) => a.id === id);
    // A new area means a new address.
    if (area) return go({ ...c, checkout: true, how: "delivery", area, ...(c.area?.id !== area.id && { address: undefined, place: undefined, door: undefined }) });
    if (kind === "pay" && (id === "cash" || (id === "bank" && s.bank) || (id === "link" && s.link))) return go({ ...c, checkout: true, pay: id as PayBy });
    if (pick === "place") {
      if (!ready(c, s)) return go(c);
      if (c.quote?.total !== totalOf(c, s)) return go(c, { text: "Our prices have just changed, so please check the new total." });
      return { cart: { ...c, placed: true, round: (c.round ?? 0) + 1, need: undefined }, out: [{ text: "Thank you! We have your order. Someone will check it and confirm it here soon. Please wait for that before you pay." }], status: "waiting", tell: "order" };
    }
    return go(c);
  }

  // Typed words.
  const n = numberIn(text);
  if (c.asking && n !== undefined) return n > MOST ? person("person", "That is a big order! Someone from Akara Spot will answer you here to arrange it.", put(c, c.asking, n)) : go(put(c, c.asking, n));
  if (wantsAddress(c) && !needsReading(c, text)) return go({ ...c, address: cut([c.address, text].filter(Boolean).join(", "), 400), door: undefined });

  const r = said.reading;
  const found = r?.items.filter((i) => s.products.some((p) => p.id === i.productId)) ?? [];
  if (c.placed) {
    if (r?.wants === "person") return person("person");
    return { cart: c, out: [found.length ? { ...HELD, text: "We already have your order. To change it, tap Change it first." } : HELD] };
  }
  if (found.length) {
    let cart = c;
    for (const i of found) cart = put(cart, i.productId, Math.min(9999, i.more ? (cart.items.find((x) => x.productId === i.productId)?.qty ?? 0) + i.qty : i.qty));
    // A shop we do not know may pay a different price, and so may a very big order.
    if ((r!.channel === "market" && !s.wholesale) || cart.items.some((i) => i.qty > MOST)) return person("market", "Thank you! For shops, markets and big orders, someone will confirm your price here soon.", cart);
    const missed = r!.missed.length ? [{ text: `Sorry, we could not add: ${r!.missed.map((m) => cut(m, 80)).join(", ")}.` }] : [];
    return go({ ...cart, checkout: false }, ...missed);
  }
  switch (r?.wants) {
    case "person": return person("person");
    case "menu": return { cart: { ...c, asking: undefined, checkout: false }, out: [menu(s)], status: "chatting" };
    case "hours": return say(HOURS);
    case "place": return say(`We are at ${ADDRESS}.\n${MAP}\n\n${HOURS}`);
    case "delivery": return next(was, { pick: "areas" }, s);
    case "payment": return say(`You can pay by ${["cash", s.bank && "bank transfer in naira", s.link && "an online payment link"].filter(Boolean).join(", ").replace(/, ([^,]*)$/, " or $1")}. You choose when you order.`);
    case "status": return s.recent ? { cart: c, out: [{ text: progress(s.recent), buttons: [PERSON, MENU] }], status: "chatting" } : say("I do not see an order from you yet.");
    case "thanks": return c.items.length ? go(c, { text: "You are welcome!" }) : bye("You are welcome! Write to us any time.");
    case "cancel": return s.recent && !c.items.length ? next(was, { pick: "cancel" }, s) : bye("No problem, nothing was ordered. Write to us any time.");
  }
  if (r?.missed.length) return say(`Sorry, we do not have ${r.missed.map((m) => cut(m, 80)).join(", ")}.`);
  if (fresh || r?.wants === "hello") return c.items.length || c.asking ? go(c) : { cart: c, out: [welcome(s)], status: "chatting" };
  const misses = (was?.misses ?? 0) + 1;
  if (misses > 1) return { cart: { ...c, misses }, out: [{ text: "Sorry, I still did not understand. Would you like someone from Akara Spot to answer?", buttons: [PERSON, MENU] }], status: "chatting" };
  return go({ ...c, misses }, { text: "Sorry, I did not understand that." });
}

/** Kept with the basket, so the office approves the prices the customer saw. */
export const quoteOf = (c: Cart, s: Shopfront): Cart => ({ ...c, quote: { total: totalOf(c, s), prices: Object.fromEntries(lines(c, s).map((l) => [l.productId, l.unitPrice])) } });

/* Updates about an approved order */
export function update(stage: Stage, o: { total: number; fee: number; owed: number; items: { name: string; qty: number }[]; how?: "delivery" | "pickup"; pay?: PayBy }, more: { naira?: string; bank?: string; url?: string } = {}): Out {
  const pickup = o.how === "pickup";
  if (stage === "sent") return { text: pickup ? `Your order is ready. Collect it from ${ADDRESS}, at any hour.\n${MAP}${o.owed ? `\n\nTo pay: *${lira(o.owed)}*` : ""}` : `Your order is on its way to you.${o.owed && (!o.pay || o.pay === "cash") ? ` Please have *${lira(o.owed)}* in cash ready.` : ""}` };
  if (stage === "done") return { text: "Thank you for ordering from *Akara Spot*! Enjoy, and write to us any time you want more." };
  const head = `*Your order is confirmed!*\n${o.items.map((i) => `${i.qty} × ${i.name}`).join("\n")}${o.fee ? `\nDelivery: ${lira(o.fee)}` : ""}\n\nTotal: *${lira(o.total)}*`;
  if (!o.owed) return { text: `${head}\n\nIt is already paid. Thank you!` };
  const due = `To pay: *${lira(o.owed)}*${more.naira ? `, which is *${more.naira}*` : ""}`;
  if (o.pay === "link" && more.url) return { text: `${head}\n\n${due}\n\nTap below to pay online. The link works for 24 hours, and the page may show the name Stranerd, which takes payments for us.`, link: { label: "Pay now", url: more.url } };
  if (o.pay === "bank" && more.naira && more.bank) return { text: `${head}\n\n${due}\n\nPlease send it to:\n${more.bank}\n\nThen send a photo of the receipt here.` };
  if (o.pay === "bank" || o.pay === "link") return { text: `${head}\n\nWe will send you the payment details here shortly.` };
  return { text: `${head}\n\nPlease pay in cash when ${pickup ? "you collect it" : "it arrives"}.` };
}
export const paidThanks = (paid: number, owed: number): Out => ({ text: `We have received your payment of *${lira(paid)}*. Thank you!${owed ? ` ${lira(owed)} is still to pay.` : ""}` });
export const DECLINED: Out = { text: "Sorry, we cannot take this order right now. Please write to us if you would like something else." };
