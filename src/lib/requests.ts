import { matchParty, parseMessage } from "./parse.ts";
import type { ChatMessage, DB, WhatsAppRequest } from "./types.ts";

const KINDS: Record<string, string> = { image: "Photo", video: "Video", audio: "Voice note", document: "Document", sticker: "Sticker", location: "Location", contacts: "Contact card", order: "Catalogue order" };
/** One message in words. Things we cannot show yet are named instead. */
export const lineOf = (m: ChatMessage) => (m.kind in KINDS ? (m.text ? `${KINDS[m.kind]}: ${m.text}` : KINDS[m.kind]) : m.text || "A message we cannot show");
/** What the customer typed or sent, without our own replies and the buttons they tapped. */
export const messageText = (r: Pick<WhatsAppRequest, "messages">) => r.messages.filter((m) => !m.out && !m.pick).map(lineOf).join("\n");
/** Something in there can only be opened in WhatsApp. */
export const hasUnread = (r: Pick<WhatsAppRequest, "messages">) => r.messages.some((m) => !m.out && !m.place && !m.media && (m.kind in KINDS || !m.text));

const digits = (s: string) => s.replace(/\D/g, "").slice(-10);
export const samePhone = (a: string, b: string) => digits(a).length >= 7 && digits(a) === digits(b);
/** The order as far as we can tell, for someone to check. A phone number we know says more than a name. */
export function draftOf(r: WhatsAppRequest, db: Pick<DB, "customers" | "markets">) {
  const said = r.messages.filter((m) => !m.out).map((m) => m.text).filter(Boolean).join("\n");
  // What they chose with the menu needs no reading.
  const read = r.cart?.items.length ? { party: r.name, channel: "direct" as const, items: r.cart.items, missed: [] } : r.reading ?? { ...parseMessage(said, { customers: [], markets: [] }), missed: [], simple: true };
  const same = (p: { phone: string }) => samePhone(r.phone, p.phone);
  const market = db.markets.filter(same), customer = db.customers.filter(same);
  const who = market.length + customer.length === 1
    ? market[0] ? { party: market[0].name, partyId: market[0].id, channel: "market" as const } : { party: customer[0].name, partyId: customer[0].id, channel: "direct" as const }
    : matchParty(read.party || r.name, read.channel, db);
  return { ...read, ...who };
}

const lastOf = (r: Pick<WhatsAppRequest, "messages">) => r.messages.at(-1)!;
export const lastAt = (r: Pick<WhatsAppRequest, "messages">) => Date.parse(lastOf(r).at);
/** When they last wrote. WhatsApp only lets us answer for a day after that. */
export const wroteAt = (r: Pick<WhatsAppRequest, "messages">) => Math.max(0, ...r.messages.filter((m) => !m.out).map((m) => Date.parse(m.at)));
/** Waiting for someone in the office. Once a person has answered, it is the customer's turn. */
export const needsYou = (r: Pick<WhatsAppRequest, "messages" | "status" | "human" | "cart">) => r.status === "waiting" && !(r.human && !r.cart?.placed && lastOf(r).out);

export type Label = { text: string; tone: "good" | "warn" | "accent" | "plain" };
const QUIET = 36e5;
/** Where a chat stands, in a few words. */
export function labelOf(r: WhatsAppRequest, now = Date.now()): Label {
  if (r.status === "ordered") return { text: "Ordered", tone: "good" };
  if (r.status === "dismissed") return { text: r.cart ? "Ended" : "Set aside", tone: "plain" };
  if (r.status === "chatting") {
    if (now - lastAt(r) < QUIET) return { text: "Still choosing", tone: "plain" };
    return r.cart?.items.length || r.cart?.asking ? { text: "Stopped halfway", tone: "warn" } : { text: "Went quiet", tone: "plain" };
  }
  if (r.cart?.placed) return { text: "New order", tone: "accent" };
  if (!needsYou(r)) return { text: "You answered", tone: "plain" };
  if (r.cart?.need === "receipt") return { text: "Sent a receipt", tone: "accent" };
  if (r.cart || r.human) return { text: "Needs a person", tone: "warn" };
  return r.reading?.items.length ? { text: "New order", tone: "accent" } : { text: "New message", tone: "accent" };
}

/** Everything with one person, as WhatsApp itself shows it. */
export interface Person { sender: string; name: string; phone: string; now: WhatsAppRequest; chats: WhatsAppRequest[] }
export function peopleIn(requests: WhatsAppRequest[]): Person[] {
  const by = new Map<string, WhatsAppRequest[]>();
  for (const r of requests) if (r.messages.length) by.set(r.sender, [...(by.get(r.sender) ?? []), r]);
  return [...by].map(([sender, list]) => {
    const chats = list.sort((a, b) => a.createdAt - b.createdAt);
    const now = chats.find((r) => r.status === "waiting" || r.status === "chatting") ?? chats.at(-1)!;
    return { sender, now, chats, phone: now.phone, name: now.name || now.phone || "Unknown person" };
  }).sort((a, b) => lastAt(b.now) - lastAt(a.now));
}
