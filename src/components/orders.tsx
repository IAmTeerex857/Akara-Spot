"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Copy, Link2, MapPin, Pencil } from "lucide-react";
import { type LinkResult, paymentLink } from "@/app/(app)/orders/actions";
import { tell, thank } from "@/app/(app)/whatsapp/actions";
import { balanceOf, byName, count, orderTotal, paidOn, statusOf } from "@/lib/calc";
import { PAY } from "@/lib/chat";
import { useMoney } from "@/lib/currency";
import { BUSINESS_TZ, formatDate, formatLong, today } from "@/lib/dates";
import { format, lira } from "@/lib/money";
import { messageText } from "@/lib/requests";
import type { ParsedMessage } from "@/lib/parse";
import { deliverOrder, newId, recordPayment, saveOrder, useData } from "@/lib/store";
import { CHANNELS, type Channel, type Order, type OrderDelivery, type OrderStatus, type PayBy, type PaymentStatus, STATUSES, type Stage } from "@/lib/types";
import { useActions } from "./actions";
import { Tick } from "./forms";
import { PartyInput } from "./party";
import { WhatsAppIcon } from "./whatsapp-icon";
import { Badge, Button, DeleteButton, Dialog, Dot, Field, Input, MoneyInput, Problem, QtyInput, Rolling, Segmented, Select, cx, icon, useSave } from "./ui";

export const channelLabel = (c: Channel) => CHANNELS.find((x) => x.id === c)!.label;
export const channelColor = (c: Channel) => `var(--ch-${c})`;
export const itemsText = (o: Order) => o.items.map((i) => `${i.qty} ${i.name}`).join(", ");
export function PaymentBadge({ order }: { order: Order }) {
  const some = paidOn(order) > 0;
  if (order.pre) return <Badge tone="pre">{order.payment === "paid" ? "Pre-order, paid" : some ? "Pre-order, part paid" : "Pre-order"}</Badge>;
  if (order.payment === "paid") return <Badge tone="good">Paid</Badge>;
  return some ? <Badge tone="accent">Part paid</Badge> : <Badge tone="warn">On credit</Badge>;
}

/** Whether to tell the customer that their money arrived: they ordered on WhatsApp and pay by transfer or online. */
const tellsPaid = (o: Order, chats: { id: string }[]) => (o.delivery?.pay === "bank" || o.delivery?.pay === "link") && chats.some((r) => r.id === o.id);
/** What the office reads after recording a payment. */
const thanked = async (id: string, done: string) => { const r = await thank(id).catch(() => ({ ok: false as const, error: "No connection" })); return r.ok ? `${done}, and they have been told` : `${done}, but they have not been told. ${r.error}`; };

/** A message to start an order from. One that came in by itself carries the id of its request, which the order takes over. */
export type OrderSource = ParsedMessage & { message: string; request?: string; prices?: Record<string, number>; fee?: number; delivery?: OrderDelivery };

interface Line {
  productId: string;
  name: string;
  qty: number;
  unitPrice: number;
  /** The user typed this price, so switching channel leaves it alone. */
  own: boolean;
}

export function OrderForm({ order, from, onClose }: { order?: Order; from?: OrderSource; onClose: () => void }) {
  const { products, customers, markets, requests, shop } = useData();
  const { open, toast } = useActions();
  const { about } = useMoney();
  // Everything typed lives here, so a save from someone else can never wipe it.
  const [channel, setChannel] = useState<Channel>(order?.channel ?? from?.channel ?? "walk-in");
  const [party, setParty] = useState(order ? (order.party === "Walk-in" ? "" : order.party) : (from?.party ?? ""));
  const [partyId, setPartyId] = useState(order?.partyId ?? from?.partyId);
  const [date, setDate] = useState(order?.date ?? today());
  // Nothing from a message has been handed over yet.
  const [status, setStatus] = useState<OrderStatus>(order ? statusOf(order) : from ? "pre" : channel === "market" ? "credit" : "paid");
  const [ownStatus, setOwnStatus] = useState(Boolean(order || from));
  // Once saved, the order opens with its payment link ready to copy.
  const [wantsLink, setWantsLink] = useState(false);
  const byLink = wantsLink && !order && status !== "paid";
  const price = (id: string, c: Channel) => { const p = products.find((x) => x.id === id)!; return c === "market" ? p.wholesalePrice : p.retailPrice; };
  const [lines, setLines] = useState<Line[]>(() =>
    products.map((p) => {
      const was = order?.items.find((i) => i.productId === p.id);
      return { productId: p.id, name: p.name, qty: was?.qty ?? from?.items.find((i) => i.productId === p.id)?.qty ?? 0, unitPrice: was?.unitPrice ?? from?.prices?.[p.id] ?? price(p.id, order?.channel ?? channel), own: Boolean(was) };
    }),
  );
  const [touched, setTouched] = useState(Boolean(from));
  const [errors, setErrors] = useState<{ party?: string; items?: string; date?: string }>({});
  const [id] = useState(() => order?.id ?? from?.request ?? newId());
  const { busy, problem, run } = useSave();
  // Only orders from WhatsApp, or ones that already have it, say where to bring them.
  const [bring, setBring] = useState<OrderDelivery | undefined>(order?.delivery ?? from?.delivery ?? (from?.request ? { how: "delivery" } : undefined));
  const [fee, setFee] = useState(order?.fee ?? from?.fee ?? 0);
  const charge = bring?.how === "pickup" ? 0 : fee;
  const total = orderTotal(lines) + charge;
  // A pre-order that was paid early stays paid.
  const early = order ? paidOn(order) : 0;
  const payment: PaymentStatus = status === "paid" || (status === "pre" && early > 0 && early >= total) ? "paid" : "pending";
  // They may write again, or a colleague may add the order, while this form is open.
  const request = from?.request ? requests.find((r) => r.id === from.request) : undefined;
  const message = request ? messageText(request) : from?.message;
  const options = useMemo(() => byName<{ id: string; name: string; note?: string }>(channel === "market" ? markets.map((m) => ({ id: m.id, name: m.name, note: m.location })) : customers.map((c) => ({ id: c.id, name: c.name }))), [channel, markets, customers]);

  const change = (c: Channel) => {
    const crossed = (c === "market") !== (channel === "market");
    setChannel(c);
    setTouched(true);
    if (crossed) { setPartyId(options.length && partyId ? undefined : partyId); if (partyId) setParty(""); }
    setLines((l) => l.map((x) => (x.own ? x : { ...x, unitPrice: price(x.productId, c) })));
    if (!ownStatus) setStatus(c === "market" ? "credit" : "paid");
    setErrors({});
  };
  const edit = (i: number, patch: Partial<Line>) => { setTouched(true); setErrors((e) => ({ ...e, items: undefined })); setLines((l) => l.map((x, n) => (n === i ? { ...x, ...patch } : x))); };

  const save = async (close: () => void) => {
    const items = lines.filter((l) => l.qty > 0).map(({ productId, name, qty, unitPrice }) => ({ productId, name, qty, unitPrice }));
    const e: typeof errors = {};
    if (channel === "market" && !party.trim()) e.party = "Choose or type the market this order is for";
    if (!items.length) e.items = "Add at least one product with a quantity above zero";
    if (!date) e.date = "Pick a date";
    setErrors(e);
    if (Object.keys(e).length) return;
    if (!(await run(async () => { if (request?.status === "chatting") throw new Error("They are changing this order. Wait for them to send it again"); if (request && request.status !== "waiting") throw new Error("Someone has already dealt with this message"); await saveOrder({ id, channel, date, items, party: party.trim(), partyId, payment, pre: status === "pre", ...(bring && { fee: charge, delivery: { ...bring, address: bring.address?.trim() || undefined } }) }); }))) return;
    if (byLink) void open({ t: "detail", id, link: true });
    else close();
    if (order && order.payment === "pending" && payment === "paid" && balanceOf(order) > 0 && tellsPaid(order, requests)) return toast(await thanked(id, "Order updated"));
    if (order || !request || !shop.repliesOn) return toast(order ? "Order updated" : `Order saved, ${lira(total)}`);
    toast("Order saved. Telling the customer");
    const told = await tell(id, "confirmed").catch(() => ({ ok: false as const, error: "No connection" }));
    toast(told.ok ? told.note ?? "Order saved, and they have been told" : `Order saved, but they have not been told. ${told.error}`);
  };

  return (
    <Dialog title={order ? "Edit order" : "New order"} onClose={onClose} dirty={touched} className="md:!w-[560px]"
      footer={(close) => (
        <><Problem className="mb-3">{problem}</Problem><div className="flex items-center justify-between gap-4">
          <div><p className="text-[13px] text-ink-3">Total</p><p className="fig text-2xl leading-8 tracking-[-0.02em]"><Rolling text={lira(total)} /></p>{about(total) && <p className="fig text-[13px] text-ink-3">{about(total)}</p>}</div>
          <Button variant="primary" size="lg" disabled={busy} onClick={() => save(close)}>{busy ? "Saving" : byLink ? "Save and get link" : order ? "Save changes" : request && shop.repliesOn ? "Save and tell them" : "Save order"}</Button>
        </div></>
      )}>
      {() => (
        <div className="grid gap-5">
          {from && (
            <div className="rounded-2xl bg-sunken p-4">
              <p className="font-medium">{from.items.length ? "Check this before you save" : "No products found in that message"}</p>
              <p className="mt-1 whitespace-pre-wrap break-words text-ink-2">{message}</p>
              {message !== from.message && <p role="status" className="mt-3 text-warn">They have just sent more. Check it before you save</p>}
              {Boolean(from.missed?.length) && <p className="mt-3 break-words text-warn">Not on this order: {from.missed!.join(", ")}</p>}
              {from.simple && <p className="mt-3 text-warn">AI reading was not available, so this may have missed something</p>}
            </div>
          )}
          <Segmented full label="Channel" value={channel} onChange={change} options={CHANNELS} />
          <div className="grid gap-4 sm:grid-cols-[1fr_168px]">
            <Field label={channel === "market" ? "Market" : "Customer"} optional={channel !== "market"} error={errors.party}>
              {(p) => <PartyInput {...p} value={party} options={options} placeholder={channel === "market" ? "Choose or type a market" : channel === "walk-in" ? "Walk-in" : "Choose or type a name"} onChange={(n, id) => { setParty(n); setPartyId(id); setTouched(true); setErrors((e) => ({ ...e, party: undefined })); }} />}
            </Field>
            <Field label="Date" error={errors.date}>{(p) => <Input {...p} type="date" value={date} max={today()} onChange={(e) => { setDate(e.target.value); setTouched(true); }} />}</Field>
          </div>
          <fieldset>
            <legend className="mb-1.5 text-[13px] font-medium">Products</legend>
            <ul className="divide-y divide-line rounded-2xl border border-line">
              {lines.map((l, i) => (
                <li key={l.productId} className="grid grid-cols-[1fr_132px] items-center gap-x-3 gap-y-2 p-3 sm:grid-cols-[1fr_112px_132px]">
                  <div className="min-w-0"><p className="font-medium">{l.name}</p><p className="fig text-[13px] text-ink-3">{l.qty ? lira(l.qty * l.unitPrice) : `${lira(l.unitPrice)} ${channel === "market" ? "wholesale" : "retail"}`}</p></div>
                  {/* On a phone the price only takes up room once the product is on the order. */}
                  <div className={cx("max-sm:order-1 max-sm:col-span-2 max-sm:grid-cols-[1fr_132px] max-sm:items-center max-sm:gap-3", l.qty ? "max-sm:grid" : "max-sm:hidden")}>
                    <span className="text-[13px] text-ink-3 sm:hidden">Price each</span>
                    <MoneyInput aria-label={`${l.name} unit price`} value={l.unitPrice} onChange={(n) => edit(i, { unitPrice: n, own: true })} />
                  </div>
                  <QtyInput label={l.name} value={l.qty} onChange={(n) => edit(i, { qty: n })} />
                </li>
              ))}
            </ul>
            {errors.items && <p role="alert" className="mt-1.5 text-[13px] text-bad">{errors.items}</p>}
          </fieldset>
          {bring && (
            <fieldset className="grid gap-4 rounded-2xl border border-line p-4">
              <legend className="sr-only">Delivery</legend>
              <Segmented full label="How they get it" value={bring.how} onChange={(how) => { setBring({ ...bring, how }); setTouched(true); }} options={[{ id: "delivery", label: "Delivery" }, { id: "pickup", label: "They collect it" }]} />
              {bring.how === "delivery" && (
                <div className="grid gap-4 sm:grid-cols-[1fr_132px]">
                  <Field label="Bring it to" hint={bring.area}>{(p) => <Input {...p} value={bring.address ?? ""} maxLength={400} placeholder="Street, building, door" onChange={(e) => { setBring({ ...bring, address: e.target.value }); setTouched(true); }} />}</Field>
                  <Field label="Delivery fee">{(p) => <MoneyInput {...p} value={fee} onChange={(n) => { setFee(Math.min(n, 100_000)); setTouched(true); }} />}</Field>
                </div>
              )}
              <Field label="They pay by" hint={order || !shop.repliesOn ? undefined : bring.pay === "bank" ? "They get your bank details when you save" : bring.pay === "link" ? "They get a payment link when you save" : undefined}>
                {(p) => <Select {...p} value={bring.pay ?? ""} onChange={(e) => { setBring({ ...bring, pay: (e.target.value || undefined) as PayBy | undefined }); setTouched(true); }}><option value="">Not chosen</option>{(Object.keys(PAY) as PayBy[]).map((k) => <option key={k} value={k}>{PAY[k]}</option>)}</Select>}
              </Field>
            </fieldset>
          )}
          <div>
            <p className="mb-1.5 text-[13px] font-medium">Status</p>
            <Segmented full label="Status" value={status} onChange={(v) => { setStatus(v); setOwnStatus(true); setTouched(true); }} options={STATUSES} />
            <p className="mt-1.5 text-[13px] text-ink-3">{STATUSES.find((s) => s.id === status)!.note}</p>
            {!order && status !== "paid" && <label className="mt-3 flex items-center gap-3"><Tick on={wantsLink} label="Get a payment link" onChange={() => { setWantsLink(!wantsLink); setTouched(true); }} /><span><span className="block font-medium">Get a payment link</span><span className="block text-[13px] text-ink-3">Ready to copy and send as soon as you save</span></span></label>}
          </div>
        </div>
      )}
    </Dialog>
  );
}

export function OrderDetail({ id, link, onClose }: { id: string; link?: boolean; onClose: () => void }) {
  const { orders, requests } = useData();
  const o = orders.find((x) => x.id === id);
  const { open, askDelete, toast } = useActions();
  const { amount: show, about } = useMoney();
  const owed = o ? balanceOf(o) : 0;
  const [typed, setTyped] = useState<number | null>(null);
  const [error, setError] = useState<string>();
  const [payId, setPayId] = useState(newId);
  const { busy, problem, run } = useSave();
  const handing = useSave();
  if (!o) return null;
  const amount = typed ?? owed;
  const record = async () => {
    if (amount < 1) return setError("Enter an amount above zero");
    if (amount > owed) return setError(`Only ${lira(owed)} is still owed`);
    // The same id is kept until it lands, so pressing again after a dropped reply cannot pay twice.
    if (!(await run(() => recordPayment(o.id, payId, amount)))) return;
    setPayId(newId());
    setTyped(null);
    setError(undefined);
    const done = amount === owed ? "Order paid in full" : `${lira(amount)} recorded, ${lira(owed - amount)} still owed`;
    toast(tellsPaid(o, requests) ? await thanked(o.id, done) : done);
  };
  const deliver = async (paid: boolean) => {
    if (!(await handing.run(() => deliverOrder(o.id, paid)))) return;
    const done = !owed ? "Delivered" : paid ? "Delivered and paid" : `Delivered, ${lira(owed)} on credit`;
    toast(paid && owed && tellsPaid(o, requests) ? await thanked(o.id, done) : done);
  };
  return (
    <Dialog title={o.party} note={<span className="flex items-center gap-2"><Dot color={channelColor(o.channel)} />{channelLabel(o.channel)} order, {formatLong(o.date)}</span>} onClose={onClose}
      footer={(close) => (
        <div className="flex items-center justify-between gap-2">
          <DeleteButton staff label="Delete order" onClick={() => { close(); askDelete({ collection: "orders", id: o.id, title: "Delete this order?", note: `${o.party}, ${show(o.total)}. Your totals will change to match.`, done: "Order deleted" }); }} />
          <Button className="ml-auto" onClick={() => open({ t: "order", order: o })}><Pencil {...icon} />Edit order</Button>
        </div>
      )}>
      {() => (
        <div className="grid gap-6">
          <div className="flex items-end justify-between gap-3">
            <div><p className="text-[13px] text-ink-3">Total</p><p className="fig text-[40px] leading-[48px] tracking-[-0.03em]">{show(o.total)}</p></div>
            <PaymentBadge order={o} />
          </div>
          <table className="w-full">
            <thead className="text-left text-[13px] text-ink-3"><tr><th className="pb-2 font-normal">Product</th><th className="pb-2 text-right font-normal">Qty</th><th className="pb-2 text-right font-normal">Price</th><th className="pb-2 text-right font-normal">Amount</th></tr></thead>
            <tbody className="fig divide-y divide-line border-y border-line">
              {o.items.map((i) => <tr key={i.productId}><td className="py-3 font-sans">{i.name}</td><td className="text-right">{i.qty}</td><td className="text-right text-ink-3">{show(i.unitPrice)}</td><td className="text-right">{show(i.qty * i.unitPrice)}</td></tr>)}
              {o.fee > 0 && <tr><td className="py-3 font-sans" colSpan={3}>Delivery</td><td className="text-right">{show(o.fee)}</td></tr>}
            </tbody>
          </table>
          {o.pre && (
            <div className="rounded-2xl bg-pre-soft p-4">
              <p className="font-medium">Not delivered yet</p>
              <p className="text-[13px] text-ink-2">{owed ? "Tap one when they have it. It counts as a sale from that day" : "Already paid. It counts as a sale from the day you deliver it"}</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <Button variant="primary" disabled={handing.busy} onClick={() => deliver(true)} className={owed ? "" : "sm:col-span-2"}>{handing.busy ? "Saving" : owed ? "Delivered and paid" : "Mark as delivered"}</Button>
                {owed > 0 && <Button disabled={handing.busy} onClick={() => deliver(false)}>Delivered, on credit</Button>}
              </div>
              <Problem className="mt-3">{handing.problem}</Problem>
            </div>
          )}
          {link && o.payment === "pending" && <PayLink key={owed} order={o} now={!o.payments.length} />}
          {o.delivery && <Bring order={o} />}
          {o.payment === "pending" && (
            <div className="rounded-2xl bg-sunken p-4">
              <div className="mb-3 flex items-baseline justify-between"><p className="font-medium">{o.pre ? "Paid before delivery?" : "Record a payment"}</p><p className="fig text-ink-2">{lira(owed)} {o.pre ? "to pay" : "owed"}</p></div>
              <Field label="Amount received" hint={about(amount)} error={error ?? problem}>{(p) => <MoneyInput {...p} value={amount} onChange={(n) => { setTyped(n); setError(undefined); }} />}</Field>
              <Button variant={o.pre ? undefined : "primary"} className="mt-3 w-full" disabled={busy} onClick={record}>{busy ? "Saving" : amount === owed ? "Mark as paid in full" : "Record part payment"}</Button>
              {tellsPaid(o, requests) && <p className="mt-2 text-[13px] text-ink-3">They get a WhatsApp message saying their money arrived</p>}
            </div>
          )}
          {!link && o.payment === "pending" && <PayLink key={owed} order={o} />}
          {o.payments.length > 0 && (
            <div>
              <h3 className="mb-1 text-sm">Payments</h3>
              <ul className="divide-y divide-line">{o.payments.map((p) => <li key={p.id} className="flex justify-between py-2.5"><span className="text-ink-2">{formatDate(p.date)}{p.via === "link" && ", paid online"}</span><span className="fig">{show(p.amount)}</span></li>)}</ul>
            </div>
          )}
          <p className="text-[13px] text-ink-3">{count(o.items.reduce((n, i) => n + i.qty, 0), "unit")} in this order</p>
        </div>
      )}
    </Dialog>
  );
}

const TOLD: Record<Stage, string> = { confirmed: "They know it is confirmed", sent: "They know it is on its way", done: "Delivered, and thanked" };
/** Where the order goes, and what the customer has been told on WhatsApp. */
function Bring({ order }: { order: Order }) {
  const d = order.delivery!, pickup = d.how === "pickup";
  const chat = useData().requests.some((r) => r.id === order.id);
  const { toast } = useActions();
  const { busy, problem, run } = useSave();
  const say = (stage: Stage) => run(async () => {
    const r = await tell(order.id, stage).catch(() => ({ ok: false as const, error: "No connection. Check your signal, then try again" }));
    if (!r.ok) throw new Error(r.error);
    toast(r.note ?? "Sent on WhatsApp");
  });
  const next: [Stage, string] | undefined = !order.stage ? ["confirmed", "Tell them it is confirmed"] : order.stage === "confirmed" ? ["sent", pickup ? "Tell them it is ready" : "Tell them it is on its way"] : order.stage === "sent" ? ["done", pickup ? "Collected" : "Delivered"] : undefined;
  return (
    <div className="grid gap-3 rounded-2xl border border-line p-4">
      <div>
        <p className="font-medium">{pickup ? "They will collect it" : "Delivery"}{d.area && !pickup ? `, ${d.area}` : ""}</p>
        {!pickup && d.address && <p className="break-words text-ink-2">{d.address}</p>}
        <p className="flex flex-wrap gap-x-4 text-[13px] text-ink-3">{d.phone && <a href={`tel:${d.phone}`} className="fig text-accent-ink hover:underline">{d.phone}</a>}{d.map && !pickup && <a href={`https://www.google.com/maps/search/?api=1&query=${d.map.lat},${d.map.lng}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent-ink hover:underline"><MapPin {...icon} size={14} />Open the map</a>}{d.pay && <span>{PAY[d.pay]}</span>}</p>
      </div>
      {chat && <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-[13px] text-ink-3">{order.stage ? (pickup && order.stage === "sent" ? "They know it is ready" : pickup && order.stage === "done" ? "Collected, and thanked" : TOLD[order.stage]) : "They have not been told yet"}</p>{next && <Button disabled={busy} onClick={() => say(next[0])}><WhatsAppIcon {...icon} />{busy ? "Sending" : next[1]}</Button>}</div>}
      <Problem>{problem}</Problem>
    </div>
  );
}

/** A page where the customer pays exactly what is owed. The order marks itself paid when the money lands. */
function PayLink({ order, now }: { order: Order; now?: boolean }) {
  const { toast } = useActions();
  const { busy, problem, run } = useSave();
  const [link, setLink] = useState<Extract<LinkResult, { ok: true }> | null>(null);
  const make = () => run(async () => {
    const r = await paymentLink(order.id).catch(() => ({ ok: false as const, error: "No connection. Check your signal, then try again" }));
    if (!r.ok) throw new Error(r.error);
    setLink(r);
  });
  // Asked for while saving the order, so it is made without another press. Once only.
  const started = useRef(false);
  useEffect(() => {
    if (!now || started.current) return;
    started.current = true;
    void make();
  });
  const words = link && `Akara Spot: please pay ${lira(link.lira)} (${format(link.naira, "NGN")}) here: ${link.url}`;
  const until = link && new Date(link.expiresAt).toLocaleString("en-GB", { weekday: "long", hour: "2-digit", minute: "2-digit", timeZone: BUSINESS_TZ });
  return (
    <div className="rounded-2xl border border-line p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0"><p className="font-medium">Payment link</p><p className="text-[13px] text-ink-3">{link ? `${format(link.naira, "NGN")} for ${lira(link.lira)}, works until ${until}` : "Paid online, in naira or dollars"}</p></div>
        {!link && <Button disabled={busy} onClick={make}><Link2 {...icon} />{busy ? "Making it" : "Make link"}</Button>}
      </div>
      {link && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Button onClick={() => void navigator.clipboard.writeText(link.url).then(() => toast("Link copied"), () => toast("Could not copy it. Open the link instead"))}><Copy {...icon} />Copy link</Button>
          <a href={`https://wa.me/?text=${encodeURIComponent(words!)}`} target="_blank" rel="noreferrer" className="press inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-line-strong bg-surface px-4 font-medium hover:border-ink-3 md:h-10"><WhatsAppIcon {...icon} />Send</a>
          <a href={link.url} target="_blank" rel="noreferrer" className="col-span-2 truncate text-[13px] text-accent-ink hover:underline">{link.url}</a>
        </div>
      )}
      <Problem className="mt-3">{problem}</Problem>
    </div>
  );
}
