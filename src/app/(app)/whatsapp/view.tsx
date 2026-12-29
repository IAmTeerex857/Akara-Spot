"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useActions } from "@/components/actions";
import { channelLabel } from "@/components/orders";
import { Avatar, Badge, Button, Card, EmptyState, PageHeader, Pager, Problem, Segmented, icon, usePage, useSave } from "@/components/ui";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { count, sum } from "@/lib/calc";
import { useMoney } from "@/lib/currency";
import { BUSINESS_TZ, formatDate, today } from "@/lib/dates";
import { draftOf, hasUnread, lineOf, messageText } from "@/lib/requests";
import { setWaiting, useData } from "@/lib/store";
import type { WhatsAppRequest } from "@/lib/types";

const timeOf = (at: string) => {
  const d = new Date(at), day = today(d);
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: BUSINESS_TZ });
  return day === today() ? time : `${formatDate(day)}, ${time}`;
};
const lastAt = (r: WhatsAppRequest) => Date.parse(r.messages.at(-1)!.at);

export function WhatsApp({ connected }: { connected: boolean }) {
  const { requests } = useData();
  const { open } = useActions();
  const [show, setShow] = useState<"waiting" | "done">("waiting");
  const waiting = useMemo(() => requests.filter((r) => r.status === "waiting").sort((a, b) => lastAt(a) - lastAt(b)), [requests]);
  const done = useMemo(() => requests.filter((r) => r.status !== "waiting").sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)), [requests]);
  const pg = usePage(show === "waiting" ? waiting : done, 10);
  return (
    <>
      <PageHeader title="WhatsApp" note={waiting.length ? `${count(waiting.length, "person", "people")} waiting${waiting.length > 1 ? ", longest first" : ""}` : "Nobody is waiting"}>
        <Button onClick={() => open({ t: "quick" })}><WhatsAppIcon {...icon} />Paste a message</Button>
      </PageHeader>
      <div className="grid gap-4">
        <Segmented label="Show" className="justify-self-start" value={show} onChange={(v) => { setShow(v); pg.setPage(0); }} options={[{ id: "waiting", label: "Waiting", count: waiting.length }, { id: "done", label: "Done" }]} />
        {pg.rows.map((r) => <Request key={r.id} r={r} />)}
        {!pg.rows.length && (
          <Card>
            {show === "done" ? <EmptyState title="Nothing here yet" note="Messages you have dealt with stay here for two weeks" />
              : connected ? <EmptyState title="No messages waiting" note="Messages to your WhatsApp number show up here as they arrive" />
              : <EmptyState title="Your WhatsApp number is not connected yet" note="Once it is, messages show up here as they arrive. Until then, paste them in" />}
          </Card>
        )}
        {pg.pages > 1 && <Card><Pager {...pg} /></Card>}
      </div>
    </>
  );
}

function Request({ r }: { r: WhatsAppRequest }) {
  const db = useData();
  const { open, toast } = useActions();
  const { amount } = useMoney();
  const { busy, problem, run } = useSave();
  const draft = draftOf(r, db);
  const name = r.name || r.phone || "Unknown person";
  const items = draft.items.flatMap((i) => { const p = db.products.find((x) => x.id === i.productId); return p ? [{ ...i, name: p.name, price: draft.channel === "market" ? p.wholesalePrice : p.retailPrice }] : []; });
  const waiting = r.status === "waiting";
  // If the AI never answers, the simple reader's guess shows after a minute.
  const [now, setNow] = useState(() => Date.now());
  const reading = r.status === "waiting" && !r.reading && now - lastAt(r) < 60_000;
  useEffect(() => { if (reading) { const t = setTimeout(() => setNow(Date.now()), Math.max(0, lastAt(r) + 60_000 - Date.now()) + 100); return () => clearTimeout(t); } }, [reading, r]);
  const added = db.orders.some((o) => o.id === r.id);
  const move = (to: boolean) => run(async () => {
    await setWaiting(r.id, to);
    if (to) toast("Back in the queue");
    else toast("Set aside", () => void setWaiting(r.id, true).catch((e: Error) => toast(e.message)));
  });
  return (
    <Card className="grid md:grid-cols-[1fr_300px] xl:grid-cols-[1fr_360px]">
      <div className="min-w-0 p-5 md:px-6">
        <div className="flex items-center gap-3">
          <Avatar name={/\p{L}/u.test(name) ? name : "?"} />
          <div className="min-w-0 flex-1"><h2 className="truncate text-base">{name}</h2>{r.phone && r.phone !== name && <p className="fig text-[13px] text-ink-3">{r.phone}</p>}</div>
          <p className="fig shrink-0 self-start text-[13px] text-ink-3">{timeOf(r.messages.at(-1)!.at)}</p>
        </div>
        <ul className="mt-4 grid justify-items-start gap-1.5">
          {r.messages.map((m) => <li key={m.id} className="max-w-full whitespace-pre-wrap break-words rounded-2xl rounded-tl-md bg-sunken px-3.5 py-2">{lineOf(m)}</li>)}
        </ul>
      </div>
      <div className="flex min-w-0 flex-col gap-4 border-t border-line p-5 md:border-l md:border-t-0 md:px-6">
        {waiting ? (
          <>
            <div className="flex-1" aria-live="polite">
              {reading ? <p className="text-ink-3">Reading the message</p> : items.length ? (
                <>
                  <p className="text-[13px] text-ink-3">{channelLabel(draft.channel)} order{draft.party && draft.party !== name ? ` for ${draft.party}` : ""}</p>
                  <ul className="mt-1.5">{items.map((i) => <li key={i.productId} className="flex justify-between gap-3 py-1"><span className="min-w-0"><span className="fig">{i.qty}</span> {i.name}</span><span className="fig text-ink-3">{amount(i.qty * i.price)}</span></li>)}</ul>
                  <p className="mt-1.5 flex justify-between border-t border-line pt-2 font-medium"><span>Total</span><span className="fig">{amount(sum(items.map((i) => i.qty * i.price)))}</span></p>
                </>
              ) : <p className="text-ink-3">No order found in this</p>}
              {Boolean(draft.missed?.length) && <p className="mt-2 break-words text-[13px] text-warn">Not on the order: {draft.missed!.join(", ")}</p>}
              {hasUnread(r) && <p className="mt-2 text-[13px] text-warn">Voice notes, photos and files cannot be opened here yet</p>}
            </div>
            <Problem>{problem}</Problem>
            <div className="grid gap-2">
              <Button variant={items.length || reading ? "primary" : "outline"} disabled={reading} onClick={() => open({ t: "order", from: { ...draft, party: draft.party || r.name, message: messageText(r), request: r.id } })}>{items.length || reading ? "Check and add order" : "Add an order anyway"}</Button>
              <Button disabled={busy} onClick={() => move(false)}>Not an order</Button>
            </div>
          </>
        ) : (
          <>
            <div className="flex-1"><Badge tone={r.status === "ordered" ? "good" : "plain"}>{r.status === "ordered" ? "Order added" : "Not an order"}</Badge></div>
            <Problem>{problem}</Problem>
            {r.status === "ordered" ? (added ? <Button onClick={() => open({ t: "detail", id: r.id })}>See the order</Button> : <p className="text-[13px] text-ink-3">That order has been deleted</p>)
              : <Button disabled={busy} onClick={() => move(true)}>Put back in the queue</Button>}
          </>
        )}
      </div>
    </Card>
  );
}

/** On Home, only while someone is waiting. */
export function WaitingOnWhatsApp() {
  const n = useData().requests.filter((r) => r.status === "waiting").length;
  if (!n) return null;
  return (
    <Link href="/whatsapp" prefetch className="press mb-4 flex min-h-12 items-center gap-3 rounded-2xl bg-accent-soft px-4 py-2 font-medium text-accent-ink">
      <WhatsAppIcon size={18} /><span className="flex-1">{count(n, "person", "people")} waiting on WhatsApp</span><span className="text-[13px]">Open</span>
    </Link>
  );
}
