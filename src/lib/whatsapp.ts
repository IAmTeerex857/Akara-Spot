import { createHmac, timingSafeEqual } from "node:crypto";
import type { Out } from "./chat.ts";

/* What WhatsApp sends us, turned into plain messages. Everything here is outside input. */

export interface Incoming { id: string; sender: string; phone: string; name: string; kind: string; text: string; at: string; more: { pick?: string; media?: string; place?: { lat: number; lng: number } } }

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
  // A pin can carry the name and address of the place.
  if (m.type === "location") return words([m.location?.name, m.location?.address].filter((v) => typeof v === "string" && v.trim()).join(", "), 300);
  if (m.type === "interactive") return words(m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title, 4000);
  return words(m[m.type]?.body ?? m[m.type]?.text ?? m[m.type]?.caption, 4000);
}

/** The parts of a message that are not words. */
function moreOf(m: Json) {
  const pick = words(m.interactive?.button_reply?.id ?? m.interactive?.list_reply?.id, 200), media = words(m[m.type]?.id, 100);
  const lat = m.location?.latitude, lng = m.location?.longitude;
  return { ...(pick && { pick }), ...(/^\d+$/.test(media) && { media }), ...(typeof lat === "number" && typeof lng === "number" && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && { place: { lat, lng } }) };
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
      out.push({ id, sender, phone: /^\d{6,15}$/.test(from) ? `+${from}` : "", name: words(who?.profile?.name, 120), kind, text: textOf(m), at: new Date(seconds * 1000).toISOString(), more: moreOf(m) });
    }
  }
  return out;
}

/** Messages of ours that did not arrive, with WhatsApp's reason. */
export function failures(body: unknown): { id: string; code: string }[] {
  return list((body as Json)?.entry).flatMap((e) => list(e?.changes)).filter((c) => c?.field === "messages").flatMap((c) => list(c.value?.statuses))
    .filter((s) => s?.status === "failed" && words(s.id, 300)).map((s) => ({ id: words(s.id, 300), code: String(s.errors?.[0]?.code ?? "unknown").slice(0, 20) }));
}

/** One of our messages the way WhatsApp wants it. */
export function payload(o: Out, site: string) {
  const header = o.image && { header: { type: "image", image: { link: `${site}/menu/${o.image}.jpg` } } };
  const body = { text: o.text }, footer = o.footer && { footer: { text: o.footer } };
  const interactive = (v: object) => ({ type: "interactive", interactive: { ...v, body } });
  if (o.list) return interactive({ type: "list", ...footer, action: { button: o.list.button, sections: [{ rows: o.list.rows.map((r) => ({ id: r.id, title: r.title, ...(r.note && { description: r.note }) })) }] } });
  if (o.askPlace) return interactive({ type: "location_request_message", action: { name: "send_location" } });
  if (o.link) return interactive({ type: "cta_url", ...header, ...footer, action: { name: "cta_url", parameters: { display_text: o.link.label, url: o.link.url } } });
  if (o.buttons?.length) return interactive({ type: "button", ...header, ...footer, action: { buttons: o.buttons.map(([id, title]) => ({ type: "reply", reply: { id, title } })) } });
  return { type: "text", text: { body: o.text, preview_url: false } };
}
