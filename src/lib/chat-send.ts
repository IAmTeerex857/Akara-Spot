import "server-only";
import { randomUUID } from "node:crypto";
import type { Out } from "@/lib/chat";
import { SITE } from "@/lib/email/send";
import type { ChatMessage } from "@/lib/types";
import { payload } from "@/lib/whatsapp";

const API = "https://graph.facebook.com/v27.0";
export const canSend = () => Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
export const graph = (path: string, init: RequestInit = {}) => fetch(path.startsWith("https://") ? path : `${API}/${path}`, { ...init, headers: { ...init.headers, authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` }, signal: AbortSignal.timeout(12_000), cache: "no-store" });
const post = (body: object) => graph(`${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ messaging_product: "whatsapp", ...body }) });

/** Codes for a message with a part that is missing or not allowed. */
const UNFIT = new Set([100, 131008, 131009]);
export interface Person { sender: string; phone: string }
/** Sends in order and stops at the first that fails. Every message comes back as it should be kept, with the reason when it did not go. */
export async function sendAll(to: Person, outs: Out[]): Promise<ChatMessage[]> {
  const kept: ChatMessage[] = [];
  for (const o of outs) {
    // WhatsApp times its messages in whole seconds. Ours match, so the two stay in order.
    const m: ChatMessage = { id: `failed-${randomUUID()}`, kind: "text", text: o.link ? `${o.text}\n${o.link.url}` : o.text, at: new Date(Math.floor(Date.now() / 1000) * 1000).toISOString(), out: true };
    try {
      // Someone with a WhatsApp username may have no phone number here.
      const go = async (body: object) => { const res = await post({ recipient_type: "individual", ...(to.phone ? { to: to.phone.replace(/\D/g, "") } : { recipient: to.sender }), ...body }); return { status: res.status, v: await res.json().catch(() => null) }; };
      let { status, v } = await go(payload(o, SITE));
      // WhatsApp did not like the picture or the button. The words and the address still get through.
      if (o.link && UNFIT.has(v?.error?.code)) ({ status, v } = await go(payload({ text: m.text }, SITE)));
      const id = v?.messages?.[0]?.id;
      if (typeof id === "string") m.id = id;
      else m.failed = String(v?.error?.code ?? status);
    } catch { m.failed = "no answer"; }
    // The reason only. Never who it was for or what it said.
    if (m.failed) console.error("whatsapp, sending:", m.failed);
    kept.push(m);
    if (m.failed) break;
  }
  return kept;
}
/** Two blue ticks and "typing", until we answer. It does not matter if this fails. */
export const typing = (messageId: string) => post({ status: "read", message_id: messageId, typing_indicator: { type: "text" } }).catch(() => null);

/** WhatsApp's reason, in words the office can act on. */
export const whyNot = (code: string) => (code === "131047" ? "They last wrote more than a day ago, so WhatsApp does not let us message them. Call them instead" : code === "190" ? "The WhatsApp connection has expired and needs a new token" : code === "131042" ? "WhatsApp needs a working card in Meta before it sends this" : "WhatsApp did not take the message. Try again, or call them");
