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
  /** Their last order, for ordering it again. */
  before?: Before;
}
export interface Before { items: { productId: string; qty: number }[]; how?: "delivery" | "pickup"; area?: string; address?: string; place?: { lat: number; lng: number }; pay?: PayBy }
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
  /** Email the owners and office staff. */
  tell?: "order" | "person" | "receipt";
}

const MENU: [string, string] = ["menu", "See menu"], PERSON: [string, string] = ["person", "Talk to us"], AREAS: [string, string] = ["areas", "Delivery"];
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
export const PAY: Record<PayBy, string> = { cash: "Cash", bank: "Bank transfer in naira", link: "Online payment link" };

/** What to call them. A title on its own is not a name. */
export const firstName = (name: string) => /^[\p{L}'-]{2,20}/u.exec(name.trim().replace(/^(?:(?:dr|mr|mrs|ms|miss|prof|engr|pastor|sir|chief|alhaji|alhaja)\b\.?\s*)+/i, ""))?.[0] ?? "";
/** Every area costs nothing, so nobody has to choose one. */
const free = (s: Shopfront) => s.areas.every((a) => !a.fee);

const payable = (pay: PayBy | undefined, s: Shopfront) => (pay === "cash" || (pay === "bank" && s.bank) || (pay === "link" && s.link) ? pay : undefined);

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

/** The number they were asked for. Then the next product they wanted, if there was one. */
const answered = (c: Cart, qty: number): Cart => { const [asking, ...later] = c.later ?? []; return { ...put(c, c.asking!, qty), later: later.length ? later : undefined, ...(asking && { asking }) }; };

/* Questions */
const same = (s: Shopfront) => (s.before?.items ?? []).flatMap((i) => { const p = s.products.find((x) => x.id === i.productId); return p ? [{ ...i, name: p.name }] : []; });
const welcome = (s: Shopfront): Out => ({
  image: "welcome",
  text: `Welcome${same(s).length ? " back" : ""} to *Akara Spot*${s.name ? `, ${s.name}` : ""}! Nigerian bread, pies and rolls in Lefkoşa, open 24 hours.\n\nTap *See menu*, or just type what you want, like _2 agege bread and 3 meat pies_.`,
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
    c.how === "delivery" ? `Delivery${c.area ? ` to ${c.area.name}` : ""}: ${feeOf(c) ? lira(feeOf(c)) : "free"}` : `Collect from: ${ADDRESS}`,
    ...(c.how === "delivery" ? [`Bring it to: ${cut(c.address!, 300)}`] : []),
    `Payment: ${PAY[c.pay!]}`,
    `Total: *${lira(totalOf(c, s))}*`,
  ].join("\n\n"),
  buttons: [["place", "Send order"], ["change", "Change it"], ["cancel", "Cancel"]],
});
const ready = (c: Cart, s: Shopfront) => Boolean(c.checkout && !c.asking && lines(c, s).length && c.how && c.pay && (c.how === "pickup" || ((c.area || free(s)) && c.address && !c.door)));
/** Whatever is still missing, in order. */
function ask(c: Cart, s: Shopfront): Out {
  if (c.asking) return howMany(c.asking, s);
  if (!lines(c, s).length) return menu(s);
  if (!c.checkout) return summary(c, s);
  if (!c.how) return { text: "Should we bring it to you, or will you collect it?", buttons: [["delivery", "Delivery"], ["pickup", "I will collect"]] };
  if (c.how === "delivery") {
    if (!c.area && !free(s)) return { text: "Where in Northern Cyprus are you? Choose your area to see the delivery fee.", list: { button: "Choose area", rows: [...s.areas.slice(0, 9).map((a) => ({ id: `a:${a.id}`, title: cut(a.name, 24), note: cut([lira(a.fee), a.places].filter(Boolean).join(". "), 72) })), { id: "a:else", title: "Somewhere else", note: "We will tell you if we can come, and the fee" }] } };
    if (c.door) return { text: `${c.place ? "Got your location. What is" : "Thank you. Please also send"} the building name, floor and door number${c.place ? "?" : "."} Add anything that helps us find you.` };
    if (!c.address) return { askPlace: true, text: `${free(s) ? "Delivery is free. " : ""}Where exactly should we bring it? Type the ${c.area ? "" : "area, "}street, building and door number, or tap below to send your location.` };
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
const wantsAddress = (c: Cart, s: Shopfront) => Boolean(c.checkout && c.how === "delivery" && (c.area || free(s)) && (c.door || !c.address) && !c.asking && !c.placed);
/** An area or a building alone is not enough to find a door. */
const vague = (t: string) => !/\d/.test(t) && t.split(/\s+/).length < 4;
const plainWords = (t: string) => t.toLowerCase().replace(/ı/g, "i").normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, " ").trim();
/** The area they typed instead of choosing it from the list, when it can only be one. */
function areaIn(text: string, s: Shopfront) {
  const t = ` ${plainWords(text)} `;
  const hits = s.areas.filter((a) => `${a.name},${a.places}`.replace(/\b(also|and)\b/gi, ",").split(/[,()]/).map(plainWords).some((n) => {
    const at = n.length > 2 ? t.indexOf(` ${n} `) : -1;
    // Girne Kapi and Girne Caddesi are in Lefkosa, not in Girne.
    return at >= 0 && !/^(kapi|cad|caddesi|cd|sok|sokak|sk|street|road|avenue|yolu)\b/.test(t.slice(at + n.length + 2));
  }));
  return hits.length === 1 ? hits[0] : undefined;
}
/** The plainest typed answers need no reading. This gives the button they stand for. */
function typedAnswer(c: Cart, s: Shopfront, text: string): string | undefined {
  const t = text.toLowerCase().replace(/[.!,]/g, " ").replace(/\b(please|pls|abeg|i want|i will|i'?ll|by|with|it|the)\b/g, " ").replace(/\s+/g, " ").trim();
  if (!c.items.length || c.asking || c.placed || (c.misses ?? 0) > 1 || text.includes("?")) return;
  const yes = /^(yes|yeah|yep|yes o|ok|okay|sure|correct|confirm|go ahead|proceed)$/.test(t);
  if (!c.checkout) return yes || /^(no thanks|no thank you|that'?s all|nothing else|that is all)$/.test(t) ? "checkout" : undefined;
  if (!c.how) return /^(collect|pick ?up|pick|come and (collect|pick))$/.test(t) ? "pickup" : /^(home )?(deliver|delivery|bring)( to me)?$/.test(t) ? "delivery" : undefined;
  if (wantsArea(c, s) || wantsAddress(c, s)) return;
  if (!c.pay) return /^cash( on delivery)?$/.test(t) ? "pay:cash" : s.bank && /^(bank|bank transfer|transfer)$/.test(t) ? "pay:bank" : s.link && /^(online|pay online|card|link|payment link)$/.test(t) ? "pay:link" : undefined;
  return yes || /^send( order)?$/.test(t) ? "place" : undefined;
}
/** Where to bring it, typed straight after "bring it or collect". */
const saysWhere = (c: Cart, s: Shopfront, text: string) => Boolean(c.checkout && !c.how && c.items.length && !c.asking && !c.placed && !text.includes("?") && areaIn(text, s));
/** They were asked for their area and typed something. */
const wantsArea = (c: Cart, s: Shopfront) => Boolean(c.checkout && c.how === "delivery" && !c.area && !free(s) && !c.asking && !c.placed);
/** Whether the AI has to read this, or the words are enough. */
export function needsReading(cart: Cart | undefined, text: string, s: Shopfront) {
  const c = cart ?? EMPTY;
  return !(command(text) || typedAnswer(c, s, text) || (c.asking && numberIn(text) !== undefined));
}
/** What the AI has to know to read an answer: what we asked last, and what they have said so far. */
export function soFar(cart: Cart | undefined, s: Shopfront): string {
  const c = cart ?? EMPTY, name = (id?: string) => s.products.find((p) => p.id === id)?.name;
  const asked = c.placed ? "nothing. Their order is already with us, waiting to be confirmed" : (c.misses ?? 0) > 1 ? "whether they want a person to answer them" : c.asking ? `how many ${name(c.asking)} they want` : !lines(c, s).length ? "what they would like to order" : !c.checkout ? "whether this is all, or whether to add more"
    : !c.how ? "whether to deliver it or whether they will collect it" : wantsArea(c, s) ? "which area to deliver to" : wantsAddress(c, s) ? (c.door ? "the building, floor and door number" : "where exactly to bring it") : !c.pay ? "how they would like to pay" : "whether everything is right, so the order can be sent";
  return [`We asked last: ${asked}.`, c.how && `Getting it: ${c.how}${c.address ? `, to ${c.address.replace(/\s+/g, " ")}` : ""}.`, c.pay && `Paying: ${c.pay}.`].filter(Boolean).join("\n");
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
    // Sending a location says enough about how they want it.
    return c.items.length ? go({ ...cart, checkout: true, how: "delivery", asking: undefined, later: undefined }) : { cart: { ...cart, how: "delivery" }, out: [{ text: "Thank you, we have your location. What would you like to order?" }, menu(s)], status: "chatting" };
  }
  if (said.kind && !said.text && !said.pick) {
    if (["image", "document"].includes(said.kind) && s.recent?.pay === "bank" && s.recent.owed > 0)
      return { cart: { ...c, need: "receipt", order: s.recent.id }, out: [{ text: "Thank you, we have your receipt. We will check that the money has arrived and tell you here." }], status: "waiting", human: true, tell: "receipt" };
    const text = said.kind === "audio" ? "Sorry, I cannot listen to voice notes. Please type what you want, or talk to us." : "Sorry, I can only read typed messages. Please type what you want, or talk to us.";
    return c.placed ? { cart: c, out: [HELD] } : { cart: c, out: [{ text, buttons: [MENU, PERSON] }], status: "chatting" };
  }

  const text = said.text?.trim() ?? "";
  const pick = said.pick ?? command(text) ?? typedAnswer({ ...c, misses: was?.misses }, s, text);
  if (pick) {
    if (pick === "person") return person("person");
    if (c.placed) {
      if (pick === "change") return go({ ...c, placed: false, checkout: false, pay: undefined });
      if (pick === "cancel") return bye("Your order is cancelled. Write to us any time you want to order again.");
      return { cart: c, out: [HELD] };
    }
    if (pick === "hello") return c.items.length || c.asking ? go(c) : { cart: c, out: [welcome(s)], status: "chatting" };
    if (pick === "again" && same(s).length) {
      const b = s.before!, area = s.areas.find((a) => a.name === b.area);
      return go({ items: same(s).map(({ productId, qty }) => ({ productId, qty })), misses: 0, round: c.round, checkout: true, how: b.how, area: b.how === "delivery" ? area : undefined, address: b.how === "delivery" && (area || free(s)) ? b.address : undefined, place: b.how === "delivery" ? b.place : undefined, pay: payable(b.pay, s) });
    }
    if (pick === "menu") return { cart: { ...c, asking: undefined, later: undefined, checkout: false }, out: [menu(s)], status: "chatting" };
    // With something in the basket, the question they were on comes straight after.
    if (pick === "areas" && (free(s) || c.items.length)) return say(free(s) ? `Delivery is free.${c.items.length ? "" : ` You can also collect from ${ADDRESS}, at any hour.`}` : `*Delivery fees*\n${cut(areaList(s), 800)}`);
    if (pick === "areas") return { cart: c, out: [{ text: `*Delivery fees*\n${cut(areaList(s), 800)}\n\nSomewhere else? Tap Talk to us. You can also collect from ${ADDRESS}, at any hour.`, buttons: [MENU, PERSON] }], status: "chatting" };
    // Buttons on an older message, after the order went through.
    if (!c.items.length && !c.asking && ["place", "change", "cancel"].includes(pick)) return s.recent && s.recent.stage !== "done" ? { cart: c, out: [{ text: `${progress(s.recent)} To change anything, talk to us.`, buttons: [PERSON, MENU] }], status: "chatting" } : go(c);
    const [kind, id, n] = pick.split(":");
    if (kind === "p" && s.products.some((p) => p.id === id)) return go({ ...c, asking: id, later: undefined, checkout: false });
    if (kind === "q" && s.products.some((p) => p.id === id) && Number(n) > 0 && Number(n) <= MOST) return go(c.asking === id ? answered(c, Number(n)) : put(c, id, Number(n)));
    if (pick === "clear") return { cart: EMPTY, out: [menu(s)], status: "chatting" };
    if (pick === "cancel") return bye("No problem, nothing was ordered. Write to us any time.");
    if (!lines(c, s).length || (pick === "resume" && c.asking)) return go(c);

    if (pick === "checkout" || pick === "resume") return go({ ...c, asking: undefined, later: undefined, checkout: true });
    if (pick === "change") return go({ ...c, checkout: false, pay: undefined });
    if (pick === "pickup" || pick === "delivery") return go({ ...c, checkout: true, how: pick, pay: c.how === pick ? c.pay : undefined });
    // From a list sent before delivery became free.
    if (pick === "a:else" && free(s)) return go({ ...c, checkout: true, how: "delivery" });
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
  if (c.asking && n !== undefined) return n > MOST ? person("person", "That is a big order! Someone from Akara Spot will answer you here to arrange it.", put(c, c.asking, n)) : go(answered(c, n));
  const r = said.reading, sells = (id: string) => s.products.some((p) => p.id === id);
  const found = r?.items.filter((i) => sells(i.productId)) ?? [], unsure = r?.unsure?.filter(sells) ?? [], asks = r?.asks?.filter((a) => sells(a.productId)) ?? [], wants = r?.wants ?? "none";
  const nothing = !found.length && !unsure.length && !asks.length && !r?.missed.length && !r?.how && !r?.address && !r?.pay && wants === "none";
  // The AI is down or made nothing of it, but we know what we asked.
  if (nothing && !text.includes("?")) {
    if (wantsAddress(c, s) && text.length >= 4) return go({ ...c, area: c.area ?? areaIn(text, s), address: cut([c.address, text].filter(Boolean).join(", "), 400), door: !c.door && vague(text) ? true : undefined });
    if (saysWhere(c, s, text) || (wantsArea(c, s) && areaIn(text, s))) return go({ ...c, how: "delivery", area: areaIn(text, s), address: cut(text, 400), door: vague(text) ? true : undefined });
  }

  // Everything the message says goes onto the order first. "Do you deliver to Famagusta?" is a question, not an address.
  let cart = c;
  for (const i of found) cart = put(cart, i.productId, Math.min(9999, i.more ? (cart.items.find((x) => x.productId === i.productId)?.qty ?? 0) + i.qty : i.qty));
  const asksOnly = wants === "delivery" && !r?.how && text.includes("?"), where = asksOnly ? "" : (r?.address?.trim() ?? ""), pay = payable(r?.pay || undefined, s);
  if (where.length > 2) {
    const more = c.door || (c.address && where.toLowerCase().includes(c.address.toLowerCase())), full = c.door && c.address && !where.toLowerCase().includes(c.address.toLowerCase()) ? `${c.address}, ${where}` : where;
    cart = { ...cart, how: "delivery", address: cut(full, 400), area: areaIn(full, s) ?? (more || !free(s) ? c.area : undefined), place: more ? c.place : undefined, door: !c.door && !c.placed && vague(where) ? true : undefined };
  } else if (r?.how && r.how !== c.how) cart = { ...cart, how: r.how, ...(r.how === "pickup" && { area: undefined, address: undefined, place: undefined, door: undefined }) };
  if (pay) cart = { ...cart, pay };
  const chose = found.length > 0 || unsure.length > 0, details = cart.how !== c.how || cart.address !== c.address || cart.pay !== c.pay;

  const ways = `You can pay by ${["cash", s.bank && "bank transfer in naira", s.link && "an online payment link"].filter(Boolean).join(", ").replace(/, ([^,]*)$/, " or $1")}.`;
  const prices = asks.map((a) => { const p = s.products.find((x) => x.id === a.productId)!; return a.qty > 1 ? `${a.qty} × ${p.name}: *${lira(a.qty * p.price)}*` : `${p.name}: *${lira(p.price)}* each`; }).join("\n");
  /** The answer to a question, whatever else the message says. */
  const told = prices || (wants === "hours" ? HOURS : wants === "place" ? `We are at ${ADDRESS}.\n${MAP}\n\n${HOURS}` : wants === "payment" ? (c.placed || c.pay ? ways : `${ways} You choose when you order.`)
    : wants === "delivery" ? (free(s) ? `Delivery is free.${cart.items.length ? "" : ` You can also collect from ${ADDRESS}, at any hour.`}` : `*Delivery fees*\n${cut(areaList(s), 800)}${cart.items.length ? "" : `\n\nSomewhere else? Tap Talk to us. You can also collect from ${ADDRESS}, at any hour.`}`)
    : wants === "time" ? (s.recent && s.recent.stage !== "done" && !c.items.length ? progress(s.recent) : c.placed ? "Someone is checking your order now. We will tell you here when it is on its way." : "Once you send your order, someone confirms it here, and we tell you when it is on its way.") : "");
  const notes: Out[] = [...(r?.missed.length ? [{ text: `Sorry, we do not have ${r.missed.map((m) => cut(m, 80)).join(", ")}.` }] : []), ...(r?.pay && !pay ? [{ text: `Sorry, we cannot take that. ${ways}` }] : []), ...(told ? [{ text: told }] : [])];

  if (wants === "person") return person("person", undefined, cart);
  // A shop we do not know may pay a different price, and so may a very big order.
  if (chose && ((r!.channel === "market" && !s.wholesale) || cart.items.some((i) => i.qty > MOST))) return person("market", "Thank you! For shops, markets and big orders, someone will confirm your price here soon.", cart);

  // Already sent, and nobody has approved it yet. It changes in place, so it never drops out of the office's list.
  if (c.placed) {
    if (wants === "cancel" && !chose && !details) return next(was, { pick: "cancel" }, s);
    if (unsure.length) return { cart: c, out: [...notes, { text: `How many ${s.products.find((p) => p.id === unsure[0])!.name} would you like to add? Send the number with the name, like _add 2 ${s.products.find((p) => p.id === unsure[0])!.name.toLowerCase()}_.` }] };
    if (found.length || details) {
      const now = { ...cart, checkout: true, asking: undefined, later: undefined };
      if (!lines(now, s).length) return { cart: c, out: [{ text: "That would leave nothing in your order. Would you like to cancel it?", buttons: [["cancel", "Cancel order"], ["change", "Change it"], PERSON] }] };
      if (!ready(now, s)) return go({ ...now, placed: false }, ...notes);
      return { cart: { ...quoteOf(now, s), placed: true, round: (c.round ?? 0) + 1 }, out: [...notes, { text: `${review(now, s).text.replace("Please check your order", "We have changed your order")}\n\nSomeone will confirm it here soon.`, buttons: HELD.buttons }], status: "waiting", tell: "order" };
    }
    if (notes.length) return { cart: c, out: notes };
    if (wants === "change" || wants === "no") return { cart: c, out: [{ text: TELL_US, buttons: HELD.buttons }] };
    if (wants === "thanks" || wants === "yes") return { cart: c, out: [{ text: "You are welcome! We will confirm your order here soon." }] };
    return { cart: c, out: [HELD] };
  }

  if (chose) {
    const asking = unsure.length ? { asking: unsure[0], later: unsure.length > 1 ? unsure.slice(1) : undefined } : {};
    // Once they are past the basket they stay there, and see what changed.
    const on = Boolean(cart.items.length && (c.checkout || details)), then = { ...cart, checkout: on, ...asking };
    return go(then, ...notes, ...(on && !unsure.length && !ready(then, s) ? [{ text: `*Your order so far*\n${basket(then, s)}\n\nTotal: *${lira(orderTotal(lines(then, s)))}*` }] : []));
  }
  if (details) return cart.items.length ? go({ ...cart, checkout: true, asking: undefined, later: undefined }, ...notes) : { cart, out: [...notes, { text: "Thank you, we have noted that. What would you like to order?" }, menu(s)], status: "chatting" };
  // One price, and nothing chosen yet: the next question already shows it.
  if (asks.length === 1 && asks[0].qty === 1 && !c.items.length && !c.asking) return go({ ...c, asking: asks[0].productId }, ...notes.filter((o) => o.text !== told));
  if (notes.length) return c.items.length || c.asking ? go(c, ...notes) : { cart: c, out: [...notes.slice(0, -1), { ...notes.at(-1)!, buttons: [MENU, PERSON] }], status: "chatting" };

  const unsureOfUs = (was?.misses ?? 0) > 1;
  switch (wants) {
    case "yes": return unsureOfUs ? person("person") : next({ ...c }, { pick: c.asking || !c.items.length ? "resume" : ready(c, s) ? "place" : c.checkout ? "resume" : "checkout" }, s);
    case "no": return !c.items.length || unsureOfUs ? go(c) : { cart: c, out: [{ text: TELL_US, buttons: [["resume", "Continue"], ["menu", "Add more"], ["cancel", "Cancel"]] }], status: "chatting" };
    case "change": return c.items.length ? { cart: c, out: [{ text: TELL_US, buttons: [["resume", "Continue"], ["menu", "Add more"], ["clear", "Start again"]] }], status: "chatting" } : s.recent ? { cart: c, out: [{ text: `${progress(s.recent)} To change it, talk to us.`, buttons: [PERSON, MENU] }], status: "chatting" } : go(c);
    case "same": return same(s).length ? next(was, { pick: "again" }, s) : say("I do not see an earlier order from you. What would you like?");
    case "menu": case "price": return next(was, { pick: "menu" }, s);
    case "status": return s.recent ? { cart: c, out: [{ text: progress(s.recent), buttons: [PERSON, MENU] }], status: "chatting" } : say("I do not see an order from you yet.");
    case "paid": return s.recent && !s.recent.owed ? say("We have your payment. Thank you!") : s.recent?.pay === "bank" ? say("Thank you! Please send a photo of the receipt here, so we can check it.") : s.recent?.pay === "link" ? say("Thank you! We will tell you here as soon as it arrives.") : person("person");
    case "question": return { cart: { ...c, misses: 2 }, out: [{ text: "I cannot answer that one myself. Shall I ask someone from Akara Spot to answer you here?", buttons: [["person", "Yes, ask someone"], c.items.length || c.asking ? ["resume", "Continue my order"] : MENU] }], status: "chatting" };
    case "thanks": return c.items.length ? go(c, { text: "You are welcome!" }) : bye("You are welcome! Write to us any time.");
    case "cancel": return s.recent && !c.items.length ? next(was, { pick: "cancel" }, s) : bye("No problem, nothing was ordered. Write to us any time.");
  }
  if (fresh || wants === "hello") return c.items.length || c.asking ? go(c) : { cart: c, out: [welcome(s)], status: "chatting" };
  if (wantsArea(c, s)) return go(c, { text: "Please choose the closest area from the list. If yours is not there, choose Somewhere else." });
  const misses = (was?.misses ?? 0) + 1;
  if (misses > 1) return { cart: { ...c, misses }, out: [{ text: "Sorry, I still did not understand. Would you like someone from Akara Spot to answer?", buttons: [PERSON, MENU] }], status: "chatting" };
  return go({ ...c, misses }, { text: "Sorry, I did not understand that." });
}
const TELL_US = "Tell us what to change, like _make it 3 bread_, _take out the meat pie_ or _bring it to another address_.";

/** Sent once, an hour after someone stopped halfway. */
export function reminder(c: Cart, s: Shopfront): Out {
  const got = lines(c, s).map((l) => `${l.qty} × ${l.name}`).join("\n"), asked = s.products.find((p) => p.id === c.asking)?.name;
  return { text: `Hi${s.name ? ` ${s.name}` : ""}! ${got ? `Your order is still here:\n${got}\n\nWould you like to finish it?` : `You were choosing ${asked ?? "something"}. Would you still like it?`}`, buttons: [["resume", "Continue"], ["clear", "Start again"], ["cancel", "No thanks"]] };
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
  if (o.pay === "link" && more.url) return { text: `${head}\n\n${due}\n\nTap below to pay online. You can use a bank transfer or a card. The link works for 24 hours.`, link: { label: "Pay now", url: more.url } };
  if (o.pay === "bank" && more.naira && more.bank) return { text: `${head}\n\n${due}\n\nPlease send it to:\n${more.bank}\n\nThen send a photo of the receipt here.` };
  if (o.pay === "bank" || o.pay === "link") return { text: `${head}\n\nWe will send you the payment details here shortly.` };
  return { text: `${head}\n\nPlease pay in cash when ${pickup ? "you collect it" : "it arrives"}.` };
}
export const paidThanks = (paid: number, owed: number): Out => ({ text: `We have received your payment of *${lira(paid)}*. Thank you!${owed ? ` ${lira(owed)} is still to pay.` : ""}` });
export const DECLINED: Out = { text: "Sorry, we cannot take this order right now. Please write to us if you would like something else." };
