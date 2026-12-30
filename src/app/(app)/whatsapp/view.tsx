"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowUp, ChevronDown, MapPin, Phone } from "lucide-react";
import { useActions } from "@/components/actions";
import { channelLabel } from "@/components/orders";
import { Avatar, Badge, Button, Card, EmptyState, IconButton, PageHeader, Problem, SearchInput, Segmented, cx, icon, useSave } from "@/components/ui";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { count, sum } from "@/lib/calc";
import { PAY } from "@/lib/chat";
import { useMoney } from "@/lib/currency";
import { BUSINESS_TZ, formatDate, today } from "@/lib/dates";
import { type Person, draftOf, hasUnread, labelOf, lastAt, lineOf, messageText, needsYou, peopleIn, wroteAt } from "@/lib/requests";
import { setHelper, setWaiting, useData } from "@/lib/store";
import type { Cart, ChatMessage, OrderDelivery, WhatsAppRequest } from "@/lib/types";
import { type Told, decline, reply } from "./actions";

const DAY = 864e5;
const clock = (at: string | number) => new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: BUSINESS_TZ });
const dayOf = (at: string | number) => today(new Date(at));
/** The time today, the day before that. */
const when = (at: number) => (dayOf(at) === today() ? clock(at) : formatDate(dayOf(at)));
/** WhatsApp's *bold* and _italic_ marks are left out, and the customer's own order page is not repeated here. */
const plain = (t: string) => t.replace(/([*_])(\S(?:.*?\S)?)\1/g, "$2").replace(/\n?https:\/\/\S+\/order\/[0-9a-f-]{36}/g, "");
const mapLink = (p: { lat: number; lng: number }) => `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
const must = async (p: Promise<Told>) => { const r = await p.catch(() => ({ ok: false as const, error: "No connection. Check your signal, then try again" })); if (!r.ok) throw new Error(r.error); };

const WIDE = "(min-width: 1024px)";
/** Side by side on a computer. On a phone a chat fills the screen. */
const useWide = () => useSyncExternalStore((f) => { const m = matchMedia(WIDE); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, () => matchMedia(WIDE).matches, () => true);
/** Keeps "stopped halfway" and the 24 hours honest while the page stays open. */
const useNow = () => { const [now, set] = useState(() => Date.now()); useEffect(() => { const t = setInterval(() => set(Date.now()), 30_000); return () => clearInterval(t); }, []); return Math.max(now, 0); };

export function WhatsApp({ connected }: { connected: boolean }) {
  const { requests } = useData();
  const { open } = useActions();
  const wide = useWide(), now = useNow();
  const asked = useSearchParams().get("chat");
  const people = useMemo(() => peopleIn(requests), [requests]);
  const yours = useMemo(() => people.filter((p) => needsYou(p.now)).sort((a, b) => wroteAt(a.now) - wroteAt(b.now)), [people]);
  const [show, setShow] = useState<"yours" | "all">(() => (yours.length ? "yours" : "all"));
  const [q, setQ] = useState("");
  const [typed, setTyped] = useState<Record<string, string>>({});
  // Opening a chat adds one step to the browser's history, so Back returns to the list.
  const pushed = useRef(false);
  const named = asked ? people.find((p) => p.chats.some((r) => r.id === asked)) : undefined;
  const s = q.trim().toLowerCase();
  const list = (show === "yours" ? yours : people).filter((p) => !s || p.name.toLowerCase().includes(s) || p.phone.includes(s));
  // On a computer something is always open.
  const chosen = named ?? (wide ? (list[0] ?? people[0]) : undefined);
  const pick = (p: Person) => {
    const url = `/whatsapp?chat=${p.now.id}`;
    if (wide || named) return window.history.replaceState(null, "", url);
    pushed.current = true;
    window.history.pushState(null, "", url);
  };
  const back = () => { if (pushed.current) { pushed.current = false; window.history.back(); } else window.history.replaceState(null, "", "/whatsapp"); };
  const chat = chosen && <Chat key={chosen.sender} person={chosen} now={now} wide={wide} text={typed[chosen.sender] ?? ""} onText={(t) => setTyped((v) => ({ ...v, [chosen.sender]: t }))} onBack={back} />;
  return (
    <>
      <PageHeader title="WhatsApp" note={yours.length ? `${count(yours.length, "person needs", "people need")} you` : "Nobody needs you right now"}>
        <Button onClick={() => open({ t: "quick" })}><WhatsAppIcon {...icon} />Paste a message</Button>
      </PageHeader>
      <Card className="grid overflow-hidden lg:h-[calc(100dvh-216px)] lg:min-h-[480px] lg:grid-cols-[320px_minmax(0,1fr)]">
        <div className="flex min-h-0 min-w-0 flex-col lg:border-r lg:border-line">
          <div className="grid gap-3 border-b border-line p-4">
            <Segmented full label="Show" value={show} onChange={setShow} options={[{ id: "yours", label: "Needs you", count: yours.length }, { id: "all", label: "Everyone", count: people.length }]} />
            {(people.length > 8 || q) && <SearchInput label="Search people" value={q} onChange={setQ} />}
          </div>
          {list.length ? (
            <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
              {list.map((p) => <Row key={p.sender} p={p} now={now} on={chosen?.sender === p.sender} onClick={() => pick(p)} />)}
            </ul>
          ) : s ? <EmptyState title="Nobody found" note="Try another name or number" />
            : show === "yours" ? <EmptyState title="All caught up" note="New orders and people who ask for you show up here" />
            : connected ? <EmptyState title="No messages yet" note="Messages to your WhatsApp number show up here as they arrive" />
            : <EmptyState title="Your WhatsApp number is not connected yet" note="Once it is, messages show up here as they arrive. Until then, paste them in" />}
        </div>
        {wide && (chat ?? <div className="grid place-content-center"><EmptyState title="No chat open" note="Choose someone from the list" /></div>)}
      </Card>
      {!wide && chat && <Full>{chat}</Full>}
    </>
  );
}

/** Covers the whole phone screen, above the menu bar. */
function Full({ children }: { children: ReactNode }) {
  useEffect(() => { const root = document.documentElement, was = root.style.overflow; root.style.overflow = "hidden"; return () => { root.style.overflow = was; }; }, []);
  return createPortal(<div className="fixed inset-x-0 top-0 z-40 h-dvh bg-surface">{children}</div>, document.body);
}

function Row({ p, now, on, onClick }: { p: Person; now: number; on: boolean; onClick: () => void }) {
  const m = p.now.messages.at(-1)!, label = labelOf(p.now, now), you = needsYou(p.now);
  return (
    <li>
      <button type="button" aria-current={on ? "true" : undefined} onClick={onClick} className={cx("flex w-full items-start gap-3 rounded-xl px-2.5 py-3 text-left transition-colors", on ? "lg:bg-sunken" : "hover:bg-sunken")}>
        <Avatar name={/\p{L}/u.test(p.name) ? p.name : "?"} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2"><span className={cx("truncate", you ? "font-semibold" : "font-medium")}>{p.name}</span><span className="fig shrink-0 text-xs text-ink-3">{when(lastAt(p.now))}</span></span>
          <span className="block truncate text-[13px] text-ink-3">{m.out ? "Us: " : ""}{plain(lineOf(m)).replace(/\s+/g, " ")}</span>
          <span className="mt-1.5 block"><Badge tone={label.tone}>{label.text}</Badge></span>
        </span>
      </button>
    </li>
  );
}

function Chat({ person, now, wide, text, onText, onBack }: { person: Person; now: number; wide: boolean; text: string; onText: (t: string) => void; onBack: () => void }) {
  const r = person.now;
  const { shop } = useData();
  const { toast } = useActions();
  const { busy, problem, run } = useSave();
  const live = r.status === "waiting" || r.status === "chatting", label = labelOf(r, now);
  const turn = (to: "helper" | "you") => { if ((to === "you") !== r.human && !busy) void run(async () => { await setHelper(r.id, to === "helper"); toast(to === "you" ? "You are answering now. The helper stays quiet" : "The helper answers from here"); }); };
  return (
    <section aria-label={`Chat with ${person.name}`} className="grid h-full min-h-0 min-w-0 xl:grid-cols-[minmax(0,1fr)_304px]">
      <div className="flex min-h-0 min-w-0 flex-col">
        <header className="border-b border-line px-3 pb-3 pt-[max(12px,env(safe-area-inset-top))] lg:px-5 lg:pt-3">
          <div className="flex items-center gap-2.5">
            {!wide && <IconButton label="Back to everyone" onClick={onBack} className="-ml-1"><ArrowLeft {...icon} size={20} /></IconButton>}
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-base leading-6">{person.name}</h2>
              <p className="flex items-center gap-2 text-[13px] text-ink-3">{person.phone && person.phone !== person.name ? <a href={`tel:${person.phone}`} className="fig hover:underline">{person.phone}</a> : null}<Badge tone={label.tone}>{label.text}</Badge></p>
            </div>
            {live && shop.repliesOn && wide && <Who r={r} onTurn={turn} />}
          </div>
          {live && shop.repliesOn && !wide && <Who r={r} onTurn={turn} full />}
          <Problem className="mt-2">{problem}</Problem>
        </header>
        <div className="xl:hidden"><OrderBar r={r} /></div>
        <Thread person={person} />
        <Reply r={r} name={person.name} now={now} text={text} onText={onText} />
      </div>
      <aside aria-label="Their order" className="hidden min-h-0 flex-col overflow-y-auto border-l border-line p-5 xl:flex"><Side r={r} /></aside>
    </section>
  );
}

function Who({ r, onTurn, full }: { r: WhatsAppRequest; onTurn: (v: "helper" | "you") => void; full?: boolean }) {
  const value = r.human ? "you" : "helper";
  if (full) return <Segmented full className="mt-3" label="Who is answering" value={value} onChange={onTurn} options={[{ id: "helper", label: "Helper answers" }, { id: "you", label: "You answer" }]} />;
  return <div className="flex shrink-0 items-center gap-2.5 pl-3"><span aria-hidden className="text-[13px] text-ink-3">Answering</span><Segmented label="Who is answering" value={value} onChange={onTurn} options={[{ id: "helper", label: "Helper" }, { id: "you", label: "You" }]} /></div>;
}

const SHOWN = 30;
/** Everything said with this person, newest at the bottom. */
function Thread({ person }: { person: Person }) {
  const [all, setAll] = useState(false);
  const box = useRef<HTMLDivElement>(null), low = useRef(true);
  const lines = person.chats.flatMap((r) => r.messages.map((m) => ({ m, chat: r.id })));
  const hidden = all ? 0 : Math.max(0, lines.length - SHOWN), last = lines.at(-1)?.m.id;
  // Stays at the newest message, unless someone has scrolled up to read.
  useLayoutEffect(() => { const b = box.current; if (b && low.current) b.scrollTop = b.scrollHeight; }, [last]);
  return (
    <div ref={box} onScroll={(e) => { const b = e.currentTarget; low.current = b.scrollHeight - b.scrollTop - b.clientHeight < 80; }} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 lg:px-5" tabIndex={0} aria-label="Messages">
      {hidden > 0 && <button type="button" onClick={() => { low.current = false; setAll(true); }} className="press mx-auto mb-3 block h-11 rounded-lg px-3 text-[13px] text-accent-ink hover:underline md:h-8">Show {count(hidden, "earlier message")}</button>}
      <ul className="grid gap-1.5">
        {lines.slice(hidden).map(({ m, chat }, i, shown) => {
          const day = dayOf(m.at), fresh = !i || dayOf(shown[i - 1].m.at) !== day;
          return (
            <li key={m.id} className="grid">
              {fresh && <p className="my-2 justify-self-center rounded-lg bg-sunken px-2.5 py-1 text-xs text-ink-3">{formatDate(day)}</p>}
              <div className={cx("grid max-w-[86%] gap-1 md:max-w-[76%]", m.out ? "justify-items-end justify-self-end" : "justify-items-start justify-self-start")}>
                <Bubble m={m} chat={chat} />
                {m.failed && <p className="text-[13px] text-bad">Not delivered</p>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
function Bubble({ m, chat }: { m: ChatMessage; chat: string }) {
  const look = cx("max-w-full whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2", m.out ? "rounded-tr-md bg-accent-soft" : "rounded-tl-md bg-sunken");
  const time = <span className="fig ml-2.5 inline-block translate-y-0.5 text-[11px] leading-4 text-ink-3">{clock(m.at)}</span>;
  if (m.media) return <a className={cx(look, "text-accent-ink hover:underline")} target="_blank" rel="noreferrer" href={`/api/whatsapp-file?${new URLSearchParams({ chat, message: m.id })}`}>Open: {lineOf(m)}{time}</a>;
  if (m.place) return <a className={cx(look, "text-accent-ink hover:underline")} target="_blank" rel="noreferrer" href={mapLink(m.place)}>{lineOf(m)}{time}</a>;
  return <p className={look}>{m.out ? <><span className="sr-only">Sent by us: </span>{plain(m.text)}</> : lineOf(m)}{time}</p>;
}

/** The number only works through Meta, so this is where the office answers from. */
function Reply({ r, name, now, text, onText }: { r: WhatsAppRequest; name: string; now: number; text: string; onText: (t: string) => void }) {
  const { shop } = useData();
  const { busy, problem, run } = useSave();
  const late = now - wroteAt(r) > DAY;
  const send = () => run(async () => { await must(reply(r.id, text)); onText(""); });
  const pad = "border-t border-line px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 lg:px-5 lg:pb-4";
  if (late) return <div className={cx(pad, "flex items-center justify-between gap-3")}><p className="text-[13px] text-ink-3">They last wrote more than a day ago, so WhatsApp does not let us write until they do</p>{r.phone && <a href={`tel:${r.phone}`} className="press inline-flex h-11 shrink-0 items-center gap-2 rounded-xl border border-line-strong bg-surface px-4 font-medium hover:bg-sunken md:h-10"><Phone {...icon} />Call</a>}</div>;
  return (
    <form className={pad} onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <div className="flex items-end gap-2 rounded-2xl border border-line-strong bg-surface p-1.5 pl-3.5 focus-within:border-accent-ink">
        <textarea aria-label={`Reply to ${name}`} rows={1} maxLength={4000} value={text} onChange={(e) => onText(e.target.value)} placeholder="Reply on WhatsApp"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia("(hover: hover)").matches) { e.preventDefault(); if (text.trim() && !busy) void send(); } }}
          className="field-sizing-content max-h-32 min-h-11 flex-1 resize-none bg-transparent py-2.5 text-base leading-6 outline-none placeholder:text-ink-3 md:min-h-9 md:py-1.5 md:text-sm" />
        <button type="submit" aria-label="Send" disabled={busy || !text.trim()} className="press grid size-11 shrink-0 place-items-center rounded-xl bg-accent text-white hover:bg-accent-hover disabled:opacity-50 md:size-9"><ArrowUp {...icon} size={18} /></button>
      </div>
      {text && !r.human && shop.repliesOn && (r.status === "waiting" || r.status === "chatting") && <p className="mt-1.5 text-[13px] text-ink-3">When you reply, the helper stops answering this person</p>}
      <Problem className="mt-2">{problem}</Problem>
    </form>
  );
}

const NEED: Record<NonNullable<Cart["need"]>, string> = { person: "They asked for a person", receipt: "They sent a payment receipt. Check the bank before you record it", market: "A shop, market or big order. Agree the price with them", area: "They are outside your delivery areas. Agree the fee with them" };
const deliveryOf = (r: WhatsAppRequest): OrderDelivery | undefined => {
  const c = r.cart;
  return c?.how ? { how: c.how, phone: r.phone || undefined, pay: c.pay, ...(c.how === "delivery" && { area: c.area?.name, address: c.address, map: c.place }) } : undefined;
};
/** Their order as far as we can tell, and what can be done with it. */
function useOrder(r: WhatsAppRequest) {
  const db = useData();
  const { open } = useActions();
  const draft = draftOf(r, db), cart = r.cart, delivery = deliveryOf(r);
  // The prices they agreed to, if they got that far.
  const items = draft.items.flatMap((i) => { const p = db.products.find((x) => x.id === i.productId); return p ? [{ ...i, name: p.name, price: cart?.quote?.prices[p.id] ?? (draft.channel === "market" ? p.wholesalePrice : p.retailPrice) }] : []; });
  const fee = cart?.how === "delivery" ? (cart.area?.fee ?? 0) : 0;
  // If the AI never answers, the simple reader's guess shows after a minute.
  const [now, setNow] = useState(() => Date.now());
  const reading = r.status === "waiting" && !cart && !r.reading && now - lastAt(r) < 60_000;
  useEffect(() => { if (reading) { const t = setTimeout(() => setNow(Date.now()), Math.max(0, lastAt(r) + 60_000 - Date.now()) + 100); return () => clearTimeout(t); } }, [reading, r]);
  const paidFor = cart?.need === "receipt" ? db.orders.find((o) => o.id === cart.order) : undefined, added = db.orders.find((o) => o.id === r.id);
  const approve = () => open({ t: "order", from: { ...draft, party: draft.party || r.name, message: messageText(r), request: r.id, prices: cart?.quote?.prices, fee, delivery } });
  const main: { label: string; run: () => void } | undefined =
    r.status === "ordered" ? (added && { label: "See the order", run: () => open({ t: "detail", id: r.id }) })
    : r.status !== "waiting" || reading ? undefined
    : paidFor ? { label: "See the order", run: () => open({ t: "detail", id: paidFor.id }) }
    : { label: cart?.placed ? "Check and approve" : items.length ? "Check and add order" : "Add an order", run: approve };
  return { draft, cart, delivery, items, fee, total: sum(items.map((i) => i.qty * i.price)) + fee, reading, main, strong: r.status === "waiting" && Boolean(cart?.placed || paidFor || items.length), added };
}

/** The order next to the chat. */
function Side({ r, bare }: { r: WhatsAppRequest; bare?: boolean }) {
  const o = useOrder(r);
  const { amount } = useMoney();
  const { toast } = useActions();
  const { shop } = useData();
  const { busy, problem, run } = useSave();
  const [sure, setSure] = useState(false);
  const { draft, cart, delivery, items, fee } = o, waiting = r.status === "waiting";
  const move = (to: boolean) => run(async () => {
    await setWaiting(r.id, to);
    if (to) toast("Back in the list"); else toast("Set aside", () => void setWaiting(r.id, true).catch((e: Error) => toast(e.message)));
  });
  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex-1" aria-live="polite">
        {waiting && cart?.need && <p className="mb-3 rounded-xl bg-accent-soft px-3 py-2.5 text-accent-ink">{NEED[cart.need]}</p>}
        {o.reading ? <p className="text-ink-3">Reading the message</p> : items.length ? (
          <>
            <p className="text-[13px] text-ink-3">{r.status === "chatting" ? "In their basket" : `${channelLabel(draft.channel)} order${draft.party && draft.party !== r.name ? ` for ${draft.party}` : ""}`}</p>
            <ul className="mt-1.5">{items.map((i) => <li key={i.productId} className="flex justify-between gap-3 py-1"><span className="min-w-0"><span className="fig">{i.qty}</span> {i.name}</span><span className="fig text-ink-3">{amount(i.qty * i.price)}</span></li>)}
              {fee > 0 && <li className="flex justify-between gap-3 py-1"><span className="min-w-0">Delivery to {cart!.area!.name}</span><span className="fig text-ink-3">{amount(fee)}</span></li>}</ul>
            <p className="mt-1.5 flex justify-between border-t border-line pt-2 font-medium"><span>Total</span><span className="fig">{amount(o.total)}</span></p>
            {delivery && <dl className="mt-3 grid gap-2 text-[13px]">
              {delivery.how === "pickup" ? <div><dt className="sr-only">How</dt><dd>They will collect it</dd></div> : delivery.address && <div><dt className="text-ink-3">Bring it to</dt><dd className="break-words">{delivery.address}</dd></div>}
              {delivery.map && <dd><a href={mapLink(delivery.map)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent-ink hover:underline"><MapPin {...icon} size={14} />Open the map</a></dd>}
              {delivery.pay && <div><dt className="text-ink-3">Payment</dt><dd>{PAY[delivery.pay]}</dd></div>}
            </dl>}
          </>
        ) : <p className="text-ink-3">Nothing ordered yet</p>}
        {Boolean(draft.missed?.length) && <p className="mt-2 break-words text-[13px] text-warn">Not on the order: {draft.missed!.join(", ")}</p>}
        {hasUnread(r) && <p className="mt-2 text-[13px] text-warn">Something here can only be opened in WhatsApp</p>}
        {r.status === "chatting" && items.length > 0 && <p className="mt-3 text-[13px] text-ink-3">They have not sent it yet. To add it for them, switch the answering to You first</p>}
        {r.status === "ordered" && !o.added && <p className="mt-3 text-[13px] text-ink-3">That order has been deleted</p>}
      </div>
      <Problem>{problem}</Problem>
      {sure && waiting ? (
        <div className="grid gap-2">
          <p>Tell them you cannot take this order?</p>
          <Button variant="danger" disabled={busy} onClick={() => run(async () => { await must(decline(r.id)); toast("Declined, and they have been told"); })}>{busy ? "Sending" : "Yes, tell them"}</Button>
          <Button disabled={busy} onClick={() => setSure(false)}>Keep it</Button>
        </div>
      ) : (
        <div className="grid gap-2">
          {o.main && !bare && <Button variant={o.strong ? "primary" : "outline"} onClick={o.main.run}>{o.main.label}</Button>}
          {waiting && cart?.placed && <Button disabled={busy} onClick={() => setSure(true)}>Decline</Button>}
          {waiting && !cart?.placed && (!cart || !shop.repliesOn) && <Button disabled={busy} onClick={() => move(false)}>Not an order</Button>}
          {r.status === "dismissed" && !cart && <Button disabled={busy} onClick={() => move(true)}>Put back in the list</Button>}
        </div>
      )}
    </div>
  );
}

/** The same order in one line above the messages, where there is no room for it at the side. */
function OrderBar({ r }: { r: WhatsAppRequest }) {
  const o = useOrder(r);
  const { amount } = useMoney();
  const [more, setMore] = useState(false);
  if (!o.items.length && !o.main && !o.cart?.need) return null;
  return (
    <div className="border-b border-line px-3 py-2.5 lg:px-5">
      <div className="flex items-center gap-3">
        <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="press flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg text-left">
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{o.items.length ? o.items.map((i) => `${i.qty} ${i.name}`).join(", ") : o.cart?.need ? NEED[o.cart.need] : "Nothing ordered yet"}</span>
            {o.items.length > 0 && <span className="fig block truncate text-[13px] text-ink-3">{amount(o.total)}{o.delivery && (o.delivery.how === "pickup" ? ", they collect it" : ", delivery")}</span>}
          </span>
          <ChevronDown {...icon} className={cx("shrink-0 text-ink-3 transition-transform", more && "rotate-180")} />
        </button>
        {o.main && <Button variant={o.strong ? "primary" : "outline"} onClick={o.main.run}>{o.cart?.placed && r.status === "waiting" ? "Approve" : o.main.label === "Check and add order" ? "Add order" : o.main.label}</Button>}
      </div>
      {more && <div className="max-h-[44dvh] overflow-y-auto pt-3"><Side r={r} bare /></div>}
    </div>
  );
}

/** On Home, only while someone needs a person. */
export function WaitingOnWhatsApp() {
  const n = useData().requests.filter(needsYou).length;
  if (!n) return null;
  return (
    <Link href="/whatsapp" prefetch className="press mb-4 flex min-h-12 items-center gap-3 rounded-2xl bg-accent-soft px-4 py-2 font-medium text-accent-ink">
      <WhatsAppIcon size={18} /><span className="flex-1">{count(n, "person needs", "people need")} you on WhatsApp</span><span className="text-[13px]">Open</span>
    </Link>
  );
}
