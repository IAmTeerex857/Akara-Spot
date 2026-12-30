import type { Channel } from "./types.ts";

/**
 * The simple reader. It works on the device and steps in when the AI reader cannot be reached.
 * It only pre-fills the order form. Nothing here saves anything.
 */
export interface ParsedMessage {
  party: string;
  partyId?: string;
  channel: Channel;
  items: { productId: string; qty: number }[];
  /** Asked for, but not something we could put on the order. */
  missed?: string[];
  /** Read without the AI, so it deserves a closer look. */
  simple?: boolean;
}
interface Known {
  customers: { id: string; name: string }[];
  markets: { id: string; name: string }[];
}

const PRODUCTS: [string, string][] = [
  ["egg", "egg\\s?rolls?"],
  ["fish", "fish\\s?rolls?|fish\\s?pies?"],
  ["sausage", "sausage\\s?rolls?|sausages?"],
  ["meat", "meat\\s?pies?|pies?"],
  ["agege", "agege(?:\\s?breads?)?|breads?|loaf|loaves"],
];
const ANY = PRODUCTS.map(([, a]) => a).join("|");
const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100 };
const NOT_NAMES = new Set("at in the a an on coming interested ordering looking going here outside not just still good sorry please my your our for from this that market stall shop around by with and sending trying".split(" "));

const productOf = (alias: string) => PRODUCTS.find(([, a]) => new RegExp(`^(?:${a})$`, "i").test(alias))?.[0];
const title = (s: string) => s.replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase());

/** Links a name to a saved customer or market, but only when there is no doubt which one it is. */
export function matchParty(name: string, channel: Channel, known: Known): Pick<ParsedMessage, "party" | "partyId" | "channel"> {
  const flat = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();
  const n = flat(name);
  const none = { party: name.trim(), channel };
  if (!n) return none;
  const place = (s: string) => flat(s).split(",")[0].trim().replace(/\s+market$/, "");
  const customers = known.customers.filter((c) => flat(c.name) === n);
  const exact = known.markets.filter((m) => flat(m.name) === n);
  const markets = exact.length ? exact : n.includes(",") ? [] : known.markets.filter((m) => place(m.name) === place(n));
  const asMarket = markets.length === 1 && (channel === "market" || !customers.length);
  if (asMarket) return { party: markets[0].name, partyId: markets[0].id, channel: "market" };
  if (customers.length === 1 && (!markets.length || channel !== "market")) return { party: customers[0].name, partyId: customers[0].id, channel: "direct" };
  return none;
}

export function parseMessage(message: string, known: Known): ParsedMessage {
  const raw = message.replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();
  let text = raw.toLowerCase();

  // Find the party first and blank it out, so "Mile 12" is never read as a quantity.
  let party = "";
  let partyId: string | undefined;
  let isMarket = false;
  for (const m of known.markets) {
    const base = m.name.toLowerCase().split(",")[0].trim();
    const short = base.replace(/\s+market$/, "");
    const hit = [base, short].find((n) => n.length >= 4 && text.includes(n));
    if (hit) {
      party = m.name;
      partyId = m.id;
      isMarket = true;
      text = text.replace(hit, " ");
      break;
    }
  }
  if (!party) {
    const c = known.customers.find((k) => text.includes(k.name.toLowerCase()));
    if (c) {
      party = c.name;
      partyId = c.id;
    }
  }
  if (!party) {
    const m = raw.match(/(?:\bi'?m\b|\bi am\b|\bthis is\b|\bmy name is\b|\bname\s*:|\bit'?s\b|\bfrom\b)\s+([\p{L}'-]+)(?:\s+(\p{Lu}[\p{L}'-]+))?/iu);
    if (m && !NOT_NAMES.has(m[1].toLowerCase())) {
      const second = m[2] && /^\p{Lu}/u.test(m[2]) && !NOT_NAMES.has(m[2].toLowerCase()) ? ` ${m[2]}` : "";
      party = title(m[1] + second);
      const same = known.customers.find((k) => k.name.toLowerCase() === party.toLowerCase());
      partyId = same?.id;
    }
  }

  text = text
    .replace(/\bstall\s*\d+/g, "stall")
    .replace(new RegExp(`\\b(${Object.keys(WORDS).join("|")})\\b`, "g"), (w) => String(WORDS[w]))
    .replace(/\bhalf (?:a )?dozen\b/g, "6")
    .replace(/\b(\d+) dozens?\b/g, (_, n) => String(+n * 12))
    .replace(/\b(?:a |1 )?dozen\b/g, "12")
    .replace(new RegExp(`\\ban?\\s+(?=(?:${ANY})\\b)`, "g"), "1 ");

  const qty = new Map<string, number>();
  const add = (alias: string, n: string) => {
    const id = productOf(alias.trim());
    if (id && +n > 0) qty.set(id, (qty.get(id) ?? 0) + +n);
    return " ";
  };
  text = text.replace(new RegExp(`\\b(\\d{1,4})\\s*(?:x|pcs|pieces|packs?|loaves)?\\s*(?:of\\s+)?(${ANY})\\b`, "g"), (_, n, a) => add(a, n));
  text.replace(new RegExp(`\\b(${ANY})\\s*[x:=-]?\\s*(\\d{1,4})\\b`, "g"), (_, a, n) => add(a, n));

  if (!isMarket && !partyId) isMarket = /\b(market|stall|shop|store|wholesale|supply)\b/.test(text);
  return {
    party,
    partyId,
    channel: isMarket ? "market" : "direct",
    items: ["agege", "egg", "meat", "sausage", "fish"].filter((id) => qty.has(id)).map((id) => ({ productId: id, qty: qty.get(id)! })),
  };
}

/** Orders read from one paste. */
export const MAX_ORDERS = 30;
/** WhatsApp puts this in front of each message when several are copied at once: "[30/12, 14:02] Amaka: 2 bread". */
const STAMP = /^\u200e?\[[^\]]*\d{1,2}[:.]\d{2}[^\]]*\]\s*(?:([^:]{1,60}):\s*)?/;
/** Splits a paste into orders, one for each line. With copied messages it is one for each person writing in a row. */
export function splitOrders(text: string): { name: string; from: string; text: string }[] {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const copied = lines.some((l) => STAMP.test(l));
  const out: ReturnType<typeof splitOrders> = [];
  for (const line of lines) {
    const m = line.match(STAMP), last = out.at(-1);
    // A phone number is not a name.
    const from = m?.[1]?.trim() ?? "", name = /\p{L}/u.test(from) ? from : "";
    const words = (m ? line.slice(m[0].length) : copied ? line : line.replace(/^(?:[-•*]|\d{1,2}[.)])\s+/, "")).trim();
    if (copied && last && (!m || (from && from === last.from))) last.text += `\n${words}`;
    else out.push({ name, from, text: words });
  }
  return out.filter((o) => o.text);
}
