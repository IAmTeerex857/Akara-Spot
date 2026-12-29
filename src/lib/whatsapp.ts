import { createHmac, timingSafeEqual } from "node:crypto";

/* What WhatsApp sends us, turned into plain messages. Everything here is outside input. */

export interface Incoming { id: string; sender: string; phone: string; name: string; kind: string; text: string; at: string }

/** Meta signs every delivery with the app secret. Anything else is not from Meta. */
export function signed(raw: Buffer, header: string | null, secret: string) {
  const mine = Buffer.from(`sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`);
  const theirs = Buffer.from(header ?? "");
  return mine.length === theirs.length && timingSafeEqual(mine, theirs);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
const list = (v: unknown): Json[] => (Array.isArray(v) ? v : []);
// The database cannot store a null character.
const words = (v: unknown, max: number) => (typeof v === "string" ? v.replaceAll("\u0000", "").trim().slice(0, max) : "");
/** Nothing for the office to act on. */
const SKIP = new Set(["reaction", "system"]);

function textOf(m: Json): string {
  if (m.type === "interactive") return words(m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title, 4000);
  return words(m[m.type]?.body ?? m[m.type]?.text ?? m[m.type]?.caption, 4000);
}

/** The messages in one delivery. With a number id, messages to any other number are left out. */
export function incoming(body: unknown, numberId?: string): Incoming[] {
  const out: Incoming[] = [];
  for (const entry of list((body as Json)?.entry)) for (const change of list(entry?.changes)) {
    const v = change?.value;
    if (change?.field !== "messages" || (numberId && v?.metadata?.phone_number_id !== numberId)) continue;
    for (const m of list(v?.messages)) {
      const id = words(m?.id, 300), from = words(m?.from, 30), kind = words(m?.type, 30), seconds = Number(m?.timestamp);
      // People with a WhatsApp username may have no phone number here, so their WhatsApp id comes first.
      const sender = words(m?.from_user_id, 200) || from;
      if (!id || !sender || !kind || SKIP.has(kind) || !(seconds > 0 && seconds < 1e11)) continue;
      const who = list(v?.contacts).find((c) => c?.user_id === sender || (from && c?.wa_id === from));
      out.push({ id, sender, phone: /^\d{6,15}$/.test(from) ? `+${from}` : "", name: words(who?.profile?.name, 120), kind, text: textOf(m), at: new Date(seconds * 1000).toISOString() });
    }
  }
  return out;
}
