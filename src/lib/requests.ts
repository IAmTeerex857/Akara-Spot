import { matchParty, parseMessage } from "./parse.ts";
import type { DB, WhatsAppRequest } from "./types.ts";

const KINDS: Record<string, string> = { image: "Photo", video: "Video", audio: "Voice note", document: "Document", sticker: "Sticker", location: "Location", contacts: "Contact card", order: "Catalogue order" };
/** One message in words. Things we cannot show yet are named instead. */
export const lineOf = (m: WhatsAppRequest["messages"][number]) => (m.kind in KINDS ? (m.text ? `${KINDS[m.kind]}: ${m.text}` : KINDS[m.kind]) : m.text || "A message we cannot show");
export const messageText = (r: Pick<WhatsAppRequest, "messages">) => r.messages.map(lineOf).join("\n");
/** Something in there can only be opened in WhatsApp. */
export const hasUnread = (r: Pick<WhatsAppRequest, "messages">) => r.messages.some((m) => m.kind in KINDS || !m.text);

const digits = (s: string) => s.replace(/\D/g, "").slice(-10);
/** The order as far as we can tell, for someone to check. A phone number we know says more than a name. */
export function draftOf(r: WhatsAppRequest, db: Pick<DB, "customers" | "markets">) {
  const said = r.messages.map((m) => m.text).filter(Boolean).join("\n");
  const read = r.reading ?? { ...parseMessage(said, { customers: [], markets: [] }), missed: [], simple: true };
  const same = (p: { phone: string }) => digits(r.phone).length >= 7 && digits(p.phone) === digits(r.phone);
  const market = db.markets.filter(same), customer = db.customers.filter(same);
  const who = market.length + customer.length === 1
    ? market[0] ? { party: market[0].name, partyId: market[0].id, channel: "market" as const } : { party: customer[0].name, partyId: customer[0].id, channel: "direct" as const }
    : matchParty(read.party || r.name, read.channel, db);
  return { ...read, ...who };
}
