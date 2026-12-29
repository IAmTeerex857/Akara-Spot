"use client";

import Link from "next/link";
import { useMemo } from "react";
import { ArrowRight, Plus } from "lucide-react";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { WaitingOnWhatsApp } from "./whatsapp/view";
import { useActions } from "@/components/actions";
import { ChannelArc, RankBars, SalesBars, StoreMarks } from "@/components/charts";
import { PaymentBadge, channelColor, itemsText } from "@/components/orders";
import { Arcs, Button, Card, CardHead, Dot, EmptyState, PageHeader, Rolling, Stat, icon } from "@/components/ui";
import { balanceOf, count, figures, newestFirst, performance, revenueByChannel, unitsSold } from "@/lib/calc";
import { useMoney } from "@/lib/currency";
import { addDays, formatDate, formatLong, today } from "@/lib/dates";
import { useMe } from "@/lib/me";
import { useData } from "@/lib/store";

export default function Dashboard() {
  const db = useData();
  const { amount } = useMoney();
  const { open } = useActions();
  const money = useMe().role === "owner" || db.staffSeeFinancials;
  const now = today();
  const f = useMemo(() => figures(db), [db]);
  const runs = useMemo(() => performance(db.deliveries, "today", now), [db.deliveries, now]);
  const days = useMemo(() => Array.from({ length: 14 }, (_, i) => {
    const date = addDays(now, i - 13);
    const list = db.orders.filter((o) => o.date === date);
    return { date, orders: list.length, total: list.reduce((n, o) => n + o.total, 0) };
  }), [db.orders, now]);
  const recent = useMemo(() => newestFirst(db.orders).slice(0, 5), [db.orders]);
  const sold = unitsSold(db.orders);
  const owing = db.orders.filter((o) => balanceOf(o) > 0);

  return (
    <>
      <PageHeader title="Dashboard" note={formatLong(now)}>
        <Button onClick={() => open({ t: "quick" })}><WhatsAppIcon {...icon} />Add from WhatsApp</Button>
        <Button variant="primary" onClick={() => open({ t: "order" })}><Plus {...icon} />New order</Button>
      </PageHeader>
      <WaitingOnWhatsApp />

      <div className="grid gap-4 xl:grid-cols-12">
        {!money && (
          <Card className="grid grid-cols-2 xl:col-span-8">
            <Stat label="Orders today" value={<Rolling text={String(days.at(-1)!.orders)} />} note={`${count(db.orders.length, "order")} in all`} />
            <Stat label="Waiting for payment" value={<Rolling text={String(owing.length)} />} note={owing.length === 1 ? "order" : "orders"} className="border-l border-line" />
          </Card>
        )}
        {money && <Card className="grid grid-cols-2 sm:grid-cols-3 xl:col-span-8">
          <Stat label="Revenue" value={<Rolling text={amount(f.revenue)} />} note={count(db.orders.length, "order")} className="max-sm:col-span-2 max-sm:border-b max-sm:border-line" />
          <Stat label="Expenses" value={<Rolling text={amount(f.expenses)} />} note={count(db.expenses.length, "expense")} className="sm:border-l sm:border-line" />
          <Stat label="Net profit" value={<Rolling text={amount(f.profit)} />} note="Revenue minus expenses" className="border-l border-line" />
        </Card>}
        <section className="relative overflow-hidden rounded-[20px] bg-rust text-[#fdf3ec] xl:col-span-4">
          <Arcs className="absolute -bottom-px -right-20 w-64 text-[#a63f1f]" />
          <div className="relative p-5 md:px-6">
            <p className="text-[13px] text-[#f3d5c6]">Outstanding credit</p>
            <p className="fig mt-2 text-2xl leading-8 tracking-[-0.03em] md:text-[32px] md:leading-10"><Rolling text={amount(f.outstanding)} /></p>
            <Link href="/orders?status=pending" className="press -mb-3 -ml-2 flex h-11 w-fit items-center gap-1.5 rounded-lg px-2 text-[13px] text-[#f3d5c6] hover:text-white md:-mb-2 md:h-9">{count(owing.length, "order")} still owed <ArrowRight {...icon} size={14} /></Link>
          </div>
        </section>

        {money && <><Card className="xl:col-span-8">
          <CardHead title="Sales by day" note="Order totals, last 14 days" className="pb-2" />
          <SalesBars days={days} />
        </Card>
        <Card className="xl:col-span-4">
          <CardHead title="Revenue by channel" note="All orders" />
          <ChannelArc data={revenueByChannel(db.orders)} />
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
          <CardHead title={sold[0] ? `${sold[0].name} sells most` : "Top seller"} note="Units across all orders" />
          <div className="px-5 pb-6 md:px-6">{!sold.length && <p className="text-ink-3">Shows up after the first order</p>}<RankBars rows={sold.map((s) => ({ id: s.productId, label: s.name, value: s.qty }))} /></div>
        </Card>
        <Card className="xl:col-span-5">
          <CardHead title="Recent orders"><Link href="/orders" className="press flex h-11 items-center rounded-lg text-[13px] font-medium text-accent-ink hover:underline md:h-6">All orders</Link></CardHead>
          <ul className="px-2 pb-3 md:px-3">
            {recent.map((o) => (
              <li key={o.id}>
                <button type="button" onClick={() => open({ t: "detail", id: o.id })} className="press flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-sunken">
                  <Dot color={channelColor(o.channel)} />
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{o.party}</span><span className="block truncate text-[13px] text-ink-3">{itemsText(o)}</span></span>
                  <span className="shrink-0 text-right"><span className="fig block">{amount(o.total)}</span><span className="block text-[13px] text-ink-3">{o.payment === "pending" ? <PaymentBadge order={o} /> : formatDate(o.date)}</span></span>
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
