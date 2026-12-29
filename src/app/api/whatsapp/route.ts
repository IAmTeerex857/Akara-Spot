import { createHash, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { MAX_MESSAGE, readWithAI } from "@/lib/ai";
import { answer } from "@/lib/chat-worker";
import { orderWaiting } from "@/lib/email/messages";
import { SITE, send } from "@/lib/email/send";
import { parseMessage } from "@/lib/parse";
import { draftOf } from "@/lib/requests";
import { fromRow } from "@/lib/rows";
import { adminClient } from "@/lib/supabase/admin";
import { failures, incoming, signed } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const hash = (s: string) => createHash("sha256").update(s).digest();

/** Meta asks this once, when the address is entered in its settings. */
export function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const token = process.env.WHATSAPP_VERIFY_TOKEN;
  if (!token || q.get("hub.mode") !== "subscribe" || !timingSafeEqual(hash(q.get("hub.verify_token") ?? ""), hash(token))) return new Response("Not allowed", { status: 403 });
  return new Response(q.get("hub.challenge") ?? "", { headers: { "Content-Type": "text/plain" } });
}

/** Every message sent to our WhatsApp number. Meta tries again later unless it gets a 200, so that is only given once they are stored. */
export async function POST(request: Request) {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret) return new Response("Not set up", { status: 503 });
  const raw = Buffer.from(await request.arrayBuffer());
  if (!signed(raw, request.headers.get("x-hub-signature-256"), secret)) {
    // Only when it claims to come from Meta, so strangers cannot fill the table.
    if (request.headers.get("user-agent")?.startsWith("facebook")) after(() => note("bad signature"));
    return new Response("Not allowed", { status: 401 });
  }
  let body: unknown;
  try { body = JSON.parse(raw.toString("utf8")); } catch { return new Response("Not JSON", { status: 400 }); }

  const db = adminClient();
  const latest = new Map<string, string>();
  // The signature already proves this is for our app, which has one number. Meta uses more than one id for it.
  const messages = incoming(body);
  after(() => failed(body));
  after(() => note(messages.length ? "messages" : "nothing to store", describe(body)));
  for (const m of messages) {
    const { data, error } = await db.rpc("receive_whatsapp", { p_id: m.id, p_sender: m.sender, p_phone: m.phone, p_name: m.name, p_kind: m.kind, p_text: m.text, p_at: m.at, p_more: m.more });
    if (error) {
      // The reason only. Never the customer's message.
      console.error("whatsapp, storing:", error.code);
      return new Response("Try again", { status: 500 });
    }
    // Nothing comes back for a message that was already here.
    if (data[0]) latest.set(data[0].id, data[0].last_message);
  }
  after(async () => {
    if (!latest.size) return;
    const { data } = await db.from("settings").select("replies_on").single();
    await Promise.all([...latest].map(([id, last]) => (data?.replies_on ? answer(id) : read(id, last))));
  });
  return new Response("OK");
}

/** Marks what WhatsApp could not deliver. The bad news can come before we have saved the message, so it is tried twice. */
async function failed(body: unknown) {
  const db = adminClient();
  for (const f of failures(body)) for (let n = 0; n < 2; n++) {
    const { data } = await db.rpc("fail_whatsapp", { p_message: f.id, p_code: f.code });
    if (data) break;
    await new Promise((done) => setTimeout(done, 3000));
  }
}

/** Only while automatic replies are off. Reads everything the person has sent, once they stop typing. */
async function read(id: string, last: string) {
  await new Promise((done) => setTimeout(done, 4000));
  const db = adminClient();
  const [{ data: r }, { data: products }] = await Promise.all([
    db.from("requests").select("messages").eq("id", id).eq("status", "waiting").eq("last_message", last).maybeSingle(),
    db.from("products").select("id, name").order("sort"),
  ]);
  // Something newer has come in, and its own turn will read the lot.
  if (!r || !products?.length) return;
  const text = (r.messages as { text: string }[]).map((m) => m.text).filter(Boolean).join("\n").slice(-MAX_MESSAGE);
  const reading = !text ? { party: "", channel: "direct", items: [], missed: [] } : await readWithAI(text, products).catch((e) => {
    console.error("whatsapp, reading:", e instanceof Error ? e.message : "unknown error");
    const { party, channel, items } = parseMessage(text, { customers: [], markets: [] });
    return { party, channel, items, missed: [], simple: true };
  });
  const { error } = await db.from("requests").update({ reading }).eq("id", id).eq("status", "waiting").eq("last_message", last);
  if (error) return console.error("whatsapp, saving the reading:", error.code);
  if (reading.items.length) await tellOwners(id);
}

/** One email to each owner for each order, however many messages it took. */
async function tellOwners(id: string) {
  const db = adminClient();
  const { data: mine, error } = await db.from("requests").update({ notified_at: new Date().toISOString() }).eq("id", id).eq("status", "waiting").is("notified_at", null).select().maybeSingle();
  if (error) return console.error("whatsapp, owner email:", error.code);
  // Already announced, or already dealt with.
  if (!mine) return;
  const [products, customers, markets, owners] = await Promise.all([
    db.from("products").select("*"),
    db.from("customers").select("*").is("deleted_at", null),
    db.from("markets").select("*").is("deleted_at", null),
    db.from("profiles").select("id, email").eq("role", "owner").eq("active", true),
  ]);
  const request = fromRow("requests", mine);
  const draft = draftOf(request, { customers: (customers.data ?? []).map((r) => fromRow("customers", r)), markets: (markets.data ?? []).map((r) => fromRow("markets", r)) });
  const items = draft.items.flatMap(({ productId, qty }) => {
    const p = products.data?.find((x) => x.id === productId);
    return p ? [{ name: p.name as string, qty, amount: qty * (draft.channel === "market" ? p.wholesale_price : p.retail_price) }] : [];
  });
  const email = orderWaiting({ name: draft.party || request.name || request.phone, items, missed: draft.missed ?? [], site: SITE });
  const sent = await Promise.all((owners.data ?? []).map((o) => send(o.email, email, { once: `whatsapp-${id}-${o.id}` })));
  // Nobody heard about it, so the next message from this person tries again.
  if (!sent.some(Boolean)) await db.from("requests").update({ notified_at: null }).eq("id", id);
}

/** Which number and what sort of things were in a delivery. Never names, phone numbers or text. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function describe(body: any) {
  try {
    const changes = (body.entry ?? []).flatMap((e: any) => e.changes ?? []); // eslint-disable-line @typescript-eslint/no-explicit-any
    return {
      number_id: String(changes[0]?.value?.metadata?.phone_number_id ?? "").slice(0, 40) || null,
      detail: changes.map((c: any) => `${c.field}: ${Object.keys(c.value ?? {}).join(",")} [${(c.value?.messages ?? []).map((m: any) => m?.type).join(",")}]`).join("; ").slice(0, 500), // eslint-disable-line @typescript-eslint/no-explicit-any
    };
  } catch { return { number_id: null, detail: "not the usual shape" }; }
}
async function note(result: string, more: { number_id?: string | null; detail?: string } = {}) {
  const db = adminClient();
  await db.from("webhook_checks").insert({ result, ...more });
  await db.from("webhook_checks").delete().lt("at", new Date(Date.now() - 7 * 864e5).toISOString());
}
