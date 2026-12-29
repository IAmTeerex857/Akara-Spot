import { createHash, timingSafeEqual } from "node:crypto";
import { whoOwes as debts } from "@/lib/calc";
import { today } from "@/lib/dates";
import { whoOwes } from "@/lib/email/messages";
import { SITE, send } from "@/lib/email/send";
import { type Row, fromRow } from "@/lib/rows";
import { adminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const hash = (s: string) => createHash("sha256").update(s).digest();
const PAGE = 1000;

/** Vercel calls this on Monday mornings, with the secret only it and we know. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !timingSafeEqual(hash(request.headers.get("authorization") ?? ""), hash(`Bearer ${secret}`))) return new Response("Not allowed", { status: 401 });

  const db = adminClient();
  const rows: Row[] = [];
  for (let n = 0; ; n++) {
    const { data, error } = await db.from("orders").select("*").eq("payment", "pending").is("deleted_at", null).order("id").range(n * PAGE, (n + 1) * PAGE - 1);
    if (error) return Response.json({ error: "Could not read orders" }, { status: 500 });
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  const now = today();
  const list = debts(rows.map((r) => fromRow("orders", r)), now);
  if (!list.length) return Response.json({ owing: 0, sent: 0 });

  const { data: owners, error } = await db.from("profiles").select("id, email").eq("role", "owner").eq("active", true);
  if (error) return Response.json({ error: "Could not read owners" }, { status: 500 });
  // The same day never sends twice, even if this is called again.
  const sent = await Promise.all(owners.map((o) => send(o.email, whoOwes(list, SITE), { once: `owed-${now}-${o.id}` })));
  return Response.json({ owing: list.length, sent: sent.filter(Boolean).length }, { status: sent.every(Boolean) ? 200 : 502 });
}
