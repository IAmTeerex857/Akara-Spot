"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowUp, MapPin } from "lucide-react";
import { useActions } from "@/components/actions";
import { channelLabel } from "@/components/orders";
import { Avatar, Badge, Button, Card, EmptyState, PageHeader, Pager, Problem, Segmented, cx, icon, usePage, useSave } from "@/components/ui";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { count, sum } from "@/lib/calc";
import { PAY } from "@/lib/chat";
import { useMoney } from "@/lib/currency";
import { BUSINESS_TZ, formatDate, today } from "@/lib/dates";
import { draftOf, hasUnread, lineOf, messageText } from "@/lib/requests";
import { setWaiting, useData } from "@/lib/store";
import type { Cart, ChatMessage, OrderDelivery, WhatsAppRequest } from "@/lib/types";
import { type Told, decline, reply } from "./actions";

const timeOf = (at: string) => {
  const d = new Date(at), day = today(d);
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: BUSINESS_TZ });
  return day === today() ? time : `${formatDate(day)}, ${time}`;
};
const lastAt = (r: WhatsAppRequest) => Date.parse(r.messages.at(-1)!.at);

export function WhatsApp({ connected }: { connected: boolean }) {
  const { requests } = useData();
  const { open } = useActions();
  const [show, setShow] = useState<"waiting" | "chatting" | "done">("waiting");
  const waiting = useMemo(() => requests.filter((r) => r.status === "waiting").sort((a, b) => lastAt(a) - lastAt(b)), [requests]);
  const done = useMemo(() => requests.filter((r) => r.status === "ordered" || r.status === "dismissed").sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)), [requests]);
  const chatting = useMemo(() => requests.filter((r) => r.status === "chatting").sort((a, b) => lastAt(b) - lastAt(a)), [requests]);
  const pg = usePage({ waiting, chatting, done }[show], 10);
  return (
    <>
      <PageHeader title="WhatsApp" note={waiting.length ? `${count(waiting.length, "person", "people")} waiting${waiting.length > 1 ? ", longest first" : ""}` : "Nobody is waiting"}>
        <Button onClick={() => open({ t: "quick" })}><WhatsAppIcon {...icon} />Paste a message</Button>
      </PageHeader>
      <div className="grid gap-4">
        <Segmented label="Show" className="justify-self-start" value={show} onChange={(v) => { setShow(v); pg.setPage(0); }} options={[{ id: "waiting", label: "Waiting", count: waiting.length }, { id: "chatting", label: "Chatting", count: chatting.length }, { id: "done", label: "Done" }]} />
        {pg.rows.map((r) => <Request key={r.id} r={r} />)}
        {!pg.rows.length && (
          <Card>
            {show === "chatting" ? <EmptyState title="Nobody is choosing right now" note="People who are still picking from the menu show up here. They move to Waiting when they order or need you" /> : show === "done" ? <EmptyState title="Nothing here yet" note="Messages you have dealt with stay here for two weeks" />
              : connected ? <EmptyState title="No messages waiting" note="Messages to your WhatsApp number show up here as they arrive" />
              : <EmptyState title="Your WhatsApp number is not connected yet" note="Once it is, messages show up here as they arrive. Until then, paste them in" />}
          </Card>
        )}
        {pg.pages > 1 && <Card><Pager {...pg} /></Card>}
      </div>
    </>
  );
}

const must = async (p: Promise<Told>) => { const r = await p.catch(() => ({ ok: false as const, error: "No connection. Check your signal, then try again" })); if (!r.ok) throw new Error(r.error); };
const mapLink = (p: { lat: number; lng: number }) => `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
const NEED: Record<NonNullable<Cart["need"]>, string> = { person: "They asked for a person", receipt: "They sent a payment receipt. Check your bank before you record it", market: "A shop, market or big order. Agree the price with them", area: "They are outside your delivery areas. Agree the fee with them" };
const deliveryOf = (r: WhatsAppRequest): OrderDelivery | undefined => {
  const c = r.cart;
  return c?.how ? { how: c.how, phone: r.phone || undefined, pay: c.pay, ...(c.how === "delivery" && { area: c.area?.name, address: c.address, map: c.place }) } : undefined;
};

function Request({ r }: { r: WhatsAppRequest }) {
  const db = useData();
  const { open, toast } = useActions();
  const { amount } = useMoney();
  const { busy, problem, run } = useSave();
  const [sure, setSure] = useState(false);
  const draft = draftOf(r, db);
  const cart = r.cart, delivery = deliveryOf(r);
  const name = r.name || r.phone || "Unknown person";
  // The prices they agreed to, if they got that far.
  const items = draft.items.flatMap((i) => { const p = db.products.find((x) => x.id === i.productId); return p ? [{ ...i, name: p.name, price: cart?.quote?.prices[p.id] ?? (draft.channel === "market" ? p.wholesalePrice : p.retailPrice) }] : []; });
  const fee = cart?.how === "delivery" ? (cart.area?.fee ?? 0) : 0;
  const total = sum(items.map((i) => i.qty * i.price)) + fee;
  const waiting = r.status === "waiting", chatting = r.status === "chatting";
  // If the AI never answers, the simple reader's guess shows after a minute.
  const [now, setNow] = useState(() => Date.now());
  const reading = waiting && !cart && !r.reading && now - lastAt(r) < 60_000;
  useEffect(() => { if (reading) { const t = setTimeout(() => setNow(Date.now()), Math.max(0, lastAt(r) + 60_000 - Date.now()) + 100); return () => clearTimeout(t); } }, [reading, r]);
  const added = db.orders.some((o) => o.id === r.id);
  const paidFor = cart?.need === "receipt" ? db.orders.find((o) => o.id === cart.order) : undefined;
  const move = (to: boolean, done = to ? "Back in the queue" : "Set aside") => run(async () => {
    await setWaiting(r.id, to);
    if (to) toast(done);
    else toast(done, () => void setWaiting(r.id, true).catch((e: Error) => toast(e.message)));
  });
  const approve = () => open({ t: "order", from: { ...draft, party: draft.party || r.name, message: messageText(r), request: r.id, prices: cart?.quote?.prices, fee, delivery } });
  return (
    <Card className="grid md:grid-cols-[1fr_300px] xl:grid-cols-[1fr_360px]">
      <div className="flex min-w-0 flex-col p-5 md:px-6">
        <div className="flex items-center gap-3">
          <Avatar name={/\p{L}/u.test(name) ? name : "?"} />
          <div className="min-w-0 flex-1"><h2 className="truncate text-base">{name}</h2>{r.phone && r.phone !== name && <p className="fig text-[13px] text-ink-3">{r.phone}</p>}</div>
          <p className="fig shrink-0 self-start text-[13px] text-ink-3">{timeOf(r.messages.at(-1)!.at)}</p>
        </div>
        <Thread r={r} />
        <Reply key={r.id} r={r} />
      </div>
      <div className="flex min-w-0 flex-col gap-4 border-t border-line p-5 md:border-l md:border-t-0 md:px-6">
        {waiting || chatting ? (
          <>
            <div className="flex-1" aria-live="polite">
              {chatting && <p className="mb-3 text-ink-3">Still choosing. Answers go out by themselves</p>}
              {waiting && cart?.need && <p className="mb-3 rounded-xl bg-accent-soft px-3 py-2.5 text-accent-ink">{NEED[cart.need]}</p>}
              {reading ? <p className="text-ink-3">Reading the message</p> : items.length ? (
                <>
                  <p className="text-[13px] text-ink-3">{channelLabel(draft.channel)} order{draft.party && draft.party !== name ? ` for ${draft.party}` : ""}</p>
                  <ul className="mt-1.5">{items.map((i) => <li key={i.productId} className="flex justify-between gap-3 py-1"><span className="min-w-0"><span className="fig">{i.qty}</span> {i.name}</span><span className="fig text-ink-3">{amount(i.qty * i.price)}</span></li>)}
                    {fee > 0 && <li className="flex justify-between gap-3 py-1"><span className="min-w-0">Delivery to {cart!.area!.name}</span><span className="fig text-ink-3">{amount(fee)}</span></li>}</ul>
                  <p className="mt-1.5 flex justify-between border-t border-line pt-2 font-medium"><span>Total</span><span className="fig">{amount(total)}</span></p>
                  {delivery && <dl className="mt-3 grid gap-1 text-[13px]">
                    {delivery.how === "pickup" ? <div><dt className="sr-only">How</dt><dd>They will collect it</dd></div> : delivery.address && <div><dt className="text-ink-3">Bring it to</dt><dd className="break-words">{delivery.address}</dd></div>}
                    {delivery.map && <dd><a href={mapLink(delivery.map)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent-ink hover:underline"><MapPin {...icon} size={14} />Open the map</a></dd>}
                    {delivery.pay && <div><dt className="text-ink-3">Payment</dt><dd>{PAY[delivery.pay]}</dd></div>}
                  </dl>}
                </>
              ) : !cart && <p className="text-ink-3">No order found in this</p>}
              {Boolean(draft.missed?.length) && <p className="mt-2 break-words text-[13px] text-warn">Not on the order: {draft.missed!.join(", ")}</p>}
              {hasUnread(r) && <p className="mt-2 text-[13px] text-warn">Something here can only be opened in WhatsApp</p>}
            </div>
            <Problem>{problem}</Problem>
            {chatting ? (
              <div className="grid gap-2">
                <Button disabled={busy} onClick={() => move(true, "You are answering now. Automatic replies have stopped")}>Take over</Button>
              </div>
            ) : sure ? (
              <div className="grid gap-2">
                <p>Tell them you cannot take this order?</p>
                <Button variant="danger" disabled={busy} onClick={() => run(async () => { await must(decline(r.id)); toast("Declined, and they have been told"); })}>{busy ? "Sending" : "Yes, tell them"}</Button>
                <Button disabled={busy} onClick={() => setSure(false)}>Keep it</Button>
              </div>
            ) : (
              <div className="grid gap-2">
                {paidFor && <Button variant="primary" onClick={() => open({ t: "detail", id: paidFor.id })}>See the order</Button>}
                {!paidFor && <Button variant={items.length || reading ? "primary" : "outline"} disabled={reading} onClick={approve}>{cart?.placed ? "Check and approve" : items.length || reading ? "Check and add order" : "Add an order"}</Button>}
                {cart?.placed ? <Button disabled={busy} onClick={() => setSure(true)}>Decline</Button> : <Button disabled={busy} onClick={() => move(false, cart ? "Chat closed" : "Set aside")}>{cart ? "Close chat" : "Not an order"}</Button>}
              </div>
            )}
          </>
        ) : (
          <>
            <div className="flex-1"><Badge tone={r.status === "ordered" ? "good" : "plain"}>{r.status === "ordered" ? "Order added" : cart ? "Closed" : "Not an order"}</Badge></div>
            <Problem>{problem}</Problem>
            {r.status === "ordered" ? (added ? <Button onClick={() => open({ t: "detail", id: r.id })}>See the order</Button> : <p className="text-[13px] text-ink-3">That order has been deleted</p>)
              : <Button disabled={busy} onClick={() => move(true)}>Put back in the queue</Button>}
          </>
        )}
      </div>
    </Card>
  );
}

const SHOWN = 6;
function Thread({ r }: { r: WhatsAppRequest }) {
  const [all, setAll] = useState(false);
  const hidden = all ? 0 : Math.max(0, r.messages.length - SHOWN);
  return (
    <>
      {hidden > 0 && <button type="button" onClick={() => setAll(true)} className="press mt-3 h-11 self-start text-[13px] text-accent-ink hover:underline md:h-8">Show {count(hidden, "earlier message")}</button>}
      <ul className="mt-4 grid gap-1.5">
        {r.messages.slice(hidden).map((m) => (
          <li key={m.id} className={cx("grid max-w-[88%] gap-1", m.out ? "justify-self-end justify-items-end" : "justify-self-start justify-items-start")}>
            <Bubble m={m} chat={r.id} />
            {m.failed && <p className="text-[13px] text-bad">Not delivered</p>}
          </li>
        ))}
      </ul>
    </>
  );
}
/** WhatsApp's *bold* and _italic_ marks are left out. */
const plain = (t: string) => t.replace(/([*_])(\S(?:.*?\S)?)\1/g, "$2");
function Bubble({ m, chat }: { m: ChatMessage; chat: string }) {
  const look = cx("max-w-full whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2", m.out ? "rounded-tr-md bg-accent-soft" : "rounded-tl-md bg-sunken");
  if (m.media) return <a className={cx(look, "text-accent-ink hover:underline")} target="_blank" rel="noreferrer" href={`/api/whatsapp-file?${new URLSearchParams({ chat, message: m.id })}`}>Open: {lineOf(m)}</a>;
  if (m.place) return <a className={cx(look, "text-accent-ink hover:underline")} target="_blank" rel="noreferrer" href={mapLink(m.place)}>{lineOf(m)}</a>;
  return <p className={look}>{m.out ? <><span className="sr-only">Sent by us: </span>{plain(m.text)}</> : lineOf(m)}</p>;
}

/** The number only works through Meta, so this is where the office answers from. */
function Reply({ r }: { r: WhatsAppRequest }) {
  const { shop } = useData();
  const { busy, problem, run } = useSave();
  const [text, setText] = useState("");
  const send = () => run(async () => { await must(reply(r.id, text)); setText(""); });
  return (
    <form className="mt-auto pt-4" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <div className="flex items-end gap-2 rounded-2xl border border-line-strong bg-surface p-1.5 pl-3.5 focus-within:border-accent-ink">
        <textarea aria-label={`Reply to ${r.name || r.phone || "them"}`} rows={1} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Reply on WhatsApp" className="field-sizing-content max-h-40 min-h-11 flex-1 resize-none bg-transparent py-2.5 text-base leading-6 outline-none placeholder:text-ink-3 md:min-h-9 md:py-1.5 md:text-sm" />
        <button type="submit" aria-label="Send" disabled={busy || !text.trim()} className="press grid size-11 shrink-0 place-items-center rounded-xl bg-accent text-white hover:bg-accent-hover disabled:opacity-50 md:size-9"><ArrowUp {...icon} size={18} /></button>
      </div>
      {r.status === "chatting" && shop.repliesOn && <p className="mt-1.5 text-[13px] text-ink-3">Replying stops the automatic answers for this person</p>}
      <Problem className="mt-2">{problem}</Problem>
    </form>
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
