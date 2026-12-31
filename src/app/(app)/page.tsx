"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { WaitingOnWhatsApp } from "./whatsapp/view";
import { useActions } from "@/components/actions";
import { ChannelArc, RankBars, SalesBars, StoreMarks } from "@/components/charts";
import { PaymentBadge, channelColor, itemsText } from "@/components/orders";
import { Arcs, Badge, Button, Card, CardHead, Dot, EmptyState, IconButton, Input, PageHeader, Rolling, Segmented, Stat, icon } from "@/components/ui";
import { count, creditOf, delivered, figures, newestFirst, paidOn, performance, revenueByChannel, statusOf, sum, unitsSold } from "@/lib/calc";
import { useMoney } from "@/lib/currency";
import { addDays, formatDate, formatLong, inPeriod, today } from "@/lib/dates";
import { useMe } from "@/lib/me";
import { useData } from "@/lib/store";
import type { Period } from "@/lib/types";

const SPANS: { id: Period | "day"; label: string }[] = [{ id: "today", label: "Today" }, { id: "week", label: "7 days" }, { id: "month", label: "Month" }, { id: "all", label: "All time" }, { id: "day", label: "One day" }];
const WORDS: Record<Period, string> = { today: "Today", week: "Today and the six days before", month: "This calendar month", all: "All orders" };

export default function Dashboard() {
  const db = useData();
  const { amount } = useMoney();
  const { open } = useActions();
  const money = useMe().role === "owner" || db.staffSeeFinancials;
  const now = today();
  const [span, setSpan] = useState<Period | "day">("all");
  const [picked, setPicked] = useState(() => addDays(today(), -1));
  // Money, channels and top sellers follow the dates chosen. What is owed is always everything.
  const seen = useMemo(() => { const on = (date: string) => (span === "day" ? date === picked : inPeriod(date, span, now)); return { orders: delivered(db.orders).filter((o) => on(o.date)), spends: db.expenses.filter((e) => on(e.date)).length, money: figures(db, on) }; }, [db, span, picked, now]);
  const words = span === "day" ? formatLong(picked) : WORDS[span];
  const f = seen.money;
  const runs = useMemo(() => performance(db.deliveries, "today", now), [db.deliveries, now]);
  const days = useMemo(() => Array.from({ length: 14 }, (_, i) => {
    const date = addDays(now, i - 13);
    const list = delivered(db.orders).filter((o) => o.date === date);
    return { date, orders: list.length, total: list.reduce((n, o) => n + o.total, 0) };
  }), [db.orders, now]);
  const recent = useMemo(() => newestFirst(db.orders).slice(0, 5), [db.orders]);
  const sold = unitsSold(seen.orders);
  const owing = db.orders.filter((o) => creditOf(o) > 0);
  // Everything still to deliver, whatever dates are chosen.
  const pre = db.orders.filter((o) => o.pre), early = sum(pre.map(paidOn));

  return (
    <>
      <PageHeader title="Dashboard" note={formatLong(now)}>
        <Button onClick={() => open({ t: "quick" })}><WhatsAppIcon {...icon} />Add from WhatsApp</Button>
        <Button variant="primary" onClick={() => open({ t: "order" })}><Plus {...icon} />New order</Button>
      </PageHeader>
      <WaitingOnWhatsApp />
      {money && (
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Segmented label="Dates" value={span} onChange={setSpan} options={SPANS} />
          {span === "day" && (
            <div className="flex items-center gap-1 max-sm:w-full">
              <IconButton label="Day before" onClick={() => setPicked(addDays(picked, -1))}><ChevronLeft {...icon} /></IconButton>
              <Input type="date" aria-label="Day" value={picked} max={now} onChange={(e) => e.target.value && setPicked(e.target.value)} className="sm:w-40 md:h-10" />
              <IconButton label="Day after" disabled={picked >= now} onClick={() => setPicked(addDays(picked, 1))} className="disabled:opacity-35"><ChevronRight {...icon} /></IconButton>
            </div>
          )}
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-12">
        {!money && (
          <Card className="grid grid-cols-2 xl:col-span-8">
            <Stat label="Orders today" value={<Rolling text={String(days.at(-1)!.orders)} />} note={`${count(db.orders.length, "order")} in all`} />
            <Stat label="On credit" value={<Rolling text={String(owing.length)} />} note={owing.length === 1 ? "order" : "orders"} className="border-l border-line" />
          </Card>
        )}
        {money && <Card className="grid grid-cols-2 xl:col-span-8">
          <Stat label="Sales" value={<Rolling text={amount(f.sales)} />} note={`${count(seen.orders.length, "order")} delivered, paid or on credit`} />
          <Stat label="Money received" value={<Rolling text={amount(f.received)} />} note="What customers have paid you" className="border-l border-line" />
          <Stat label="Expenses" value={<Rolling text={amount(f.expenses)} />} note={count(seen.spends, "expense")} className="border-t border-line" />
          <Stat label="Net profit" value={<Rolling text={amount(f.profit)} />} note="Money received minus expenses" className="border-l border-t border-line" />
        </Card>}
        <div className="grid gap-4 sm:grid-cols-2 xl:col-span-4 xl:grid-cols-1">
        <section className="relative overflow-hidden rounded-[20px] bg-rust text-[#fdf3ec]">
          <Arcs className="absolute -bottom-px -right-20 w-64 text-[#a63f1f]" />
          <div className="relative p-5 md:px-6">
            <p className="text-[13px] text-[#f3d5c6]">On credit</p>
            <p className="fig mt-2 text-2xl leading-8 tracking-[-0.03em] md:text-[32px] md:leading-10"><Rolling text={amount(f.outstanding)} /></p>
            <Link href="/orders?status=pending" className="press -mb-3 -ml-2 flex h-11 w-fit items-center gap-1.5 rounded-lg px-2 text-[13px] text-[#f3d5c6] hover:text-white md:-mb-2 md:h-9">{count(owing.length, "order")} still owed <ArrowRight {...icon} size={14} /></Link>
          </div>
        </section>
        <Card className="p-5 md:px-6">
          <div className="flex items-center justify-between gap-3"><p className="text-[13px] text-ink-3">Pre-orders</p>{pre.length > 0 && <Badge tone="pre">{count(pre.length, "order")} to deliver</Badge>}</div>
          <p className="fig mt-2 text-2xl leading-8 tracking-[-0.03em] md:text-[32px] md:leading-10"><Rolling text={amount(sum(pre.map((o) => o.total)))} /></p>
          <p className="mt-1 text-[13px] text-ink-2">{pre.length ? `To make: ${unitsSold(pre).map((u) => `${u.qty} ${u.name}`).join(", ")}` : "Nothing waiting to be delivered"}{early > 0 && `. ${amount(early)} already paid`}</p>
          {pre.length > 0 && <Link href="/orders?status=pre" className="press -mb-3 -ml-2 flex h-11 w-fit items-center gap-1.5 rounded-lg px-2 text-[13px] text-accent-ink md:-mb-2 md:h-9">See pre-orders <ArrowRight {...icon} size={14} /></Link>}
        </Card>
        </div>

        {money && <><Card className="xl:col-span-8">
          <CardHead title="Sales by day" note="Delivered orders, last 14 days" className="pb-2" />
          <SalesBars days={days} />
        </Card>
        <Card className="xl:col-span-4">
          <CardHead title="Sales by channel" note={words} />
          <ChannelArc data={revenueByChannel(seen.orders)} />
        </Card></>}

        <Card className="xl:col-span-4">
          <CardHead title="Deliveries today" note={runs.runs ? `${count(runs.runs, "run")} logged` : "No runs logged yet"}><Link href="/deliveries/new" className="press flex h-11 items-center rounded-lg text-[13px] font-medium text-accent-ink hover:underline md:h-6">Log a run</Link></CardHead>
          <div className="px-5 pb-5 md:px-6">
            <div className="flex gap-10">
              <div><p className="fig text-[32px] leading-10 tracking-[-0.03em]">{runs.stores}<span className="text-ink-3">/{runs.planned}</span></p><p className="text-[13px] text-ink-3">stores served</p></div>
              <div><p className="fig text-[32px] leading-10 tracking-[-0.03em]">{runs.units.toLocaleString("en-NG")}</p><p className="text-[13px] text-ink-3">units delivered</p></div>
            </div>
            <ul className="mt-5 divide-y divide-line">
              {newestFirst(db.deliveries).filter((d) => d.date === now).map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-4 py-3"><div className="min-w-0"><p className="truncate font-medium">{d.driverName}</p><p className="truncate text-[13px] text-ink-3">{d.route}</p></div><StoreMarks done={d.storesDelivered} planned={d.storesPlanned} /></li>
              ))}
            </ul>
          </div>
        </Card>
        <Card className="xl:col-span-3">
          <CardHead title={sold[0] ? `${sold[0].name} sells most` : "Top seller"} note={span === "all" ? "Units across all sales" : words} />
          <div className="px-5 pb-6 md:px-6">{!sold.length && <p className="text-ink-3">{db.orders.length ? "Nothing sold then" : "Shows up after the first order"}</p>}<RankBars rows={sold.map((s) => ({ id: s.productId, label: s.name, value: s.qty }))} /></div>
        </Card>
        <Card className="xl:col-span-5">
          <CardHead title="Recent orders"><Link href="/orders" className="press flex h-11 items-center rounded-lg text-[13px] font-medium text-accent-ink hover:underline md:h-6">All orders</Link></CardHead>
          <ul className="px-2 pb-3 md:px-3">
            {recent.map((o) => (
              <li key={o.id}>
                <button type="button" onClick={() => open({ t: "detail", id: o.id })} className="press flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-sunken">
                  <Dot color={channelColor(o.channel)} />
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{o.party}</span><span className="block truncate text-[13px] text-ink-3">{itemsText(o)}</span></span>
                  <span className="shrink-0 text-right"><span className="fig block">{amount(o.total)}</span><span className="block text-[13px] text-ink-3">{statusOf(o) !== "paid" ? <PaymentBadge order={o} /> : formatDate(o.date)}</span></span>
                </button>
              </li>
            ))}
          </ul>
          {!recent.length && <EmptyState title="No orders yet" note="Add one, or paste a WhatsApp message" />}
        </Card>
      </div>
    </>
  );
}
