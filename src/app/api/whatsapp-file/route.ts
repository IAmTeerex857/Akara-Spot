import { graph } from "@/lib/chat-send";
import { office } from "@/lib/office";
import type { ChatMessage } from "@/lib/types";

export const dynamic = "force-dynamic";
/** Shown in the browser. Anything else a customer sends is only ever downloaded. */
const SAFE = ["image/jpeg", "image/png", "image/webp", "application/pdf", "audio/ogg", "audio/mpeg", "audio/mp4", "audio/aac", "audio/amr", "video/mp4", "video/3gpp"];

/** A photo, receipt or voice note from a customer, for the office only. WhatsApp keeps them for 7 days and we keep no copy. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams, id = q.get("chat") ?? "", message = q.get("message") ?? "";
  const who = await office();
  if (who.error !== undefined) return new Response(who.error, { status: 403 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const { data } = await who.db.from("requests").select("messages").eq("id", id).maybeSingle();
  const media = (data?.messages as ChatMessage[] | undefined)?.find((m) => m.id === message)?.media;
  if (!media || !/^\d+$/.test(media)) return new Response("Not found", { status: 404 });
  try {
    const about = await (await graph(media)).json();
    // The token must only ever go to Meta.
    const host = new URL(about.url).hostname;
    if (!/(^|\.)(facebook\.com|fbcdn\.net|fbsbx\.com|whatsapp\.net)$/.test(host)) throw new Error(`unexpected host ${host}`);
    const file = await graph(about.url);
    if (!file.ok || !file.body) throw new Error(`status ${file.status}`);
    const type = String(about.mime_type ?? "").split(";")[0].trim(), safe = SAFE.includes(type);
    return new Response(file.body, { headers: { "Content-Type": safe ? type : "application/octet-stream", "Content-Disposition": safe ? "inline" : "attachment", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox", "Cache-Control": "private, max-age=300" } });
  } catch (e) {
    console.error("whatsapp, opening a file:", e instanceof Error ? e.message : "unknown error");
    return new Response("WhatsApp no longer has this file. It keeps them for 7 days", { status: 410, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
