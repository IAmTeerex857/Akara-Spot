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
