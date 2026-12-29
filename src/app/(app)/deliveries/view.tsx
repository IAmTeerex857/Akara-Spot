"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronDown, Download, Plus } from "lucide-react";
import { useActions } from "@/components/actions";
import { StoreMarks } from "@/components/charts";
import { WaitingRuns } from "@/components/waiting-runs";
import { Avatar, Button, Card, CardHead, DeleteButton, EmptyState, PageHeader, Pager, Segmented, Stat, cx, icon, usePage } from "@/components/ui";
import { count, newestFirst, performance } from "@/lib/calc";
import { deliveriesCSV, download } from "@/lib/csv";
import { formatDate, today } from "@/lib/dates";
import { useMe } from "@/lib/me";
import { useData } from "@/lib/store";
import type { Delivery, Period, Product } from "@/lib/types";

const PERIODS: { id: Period; label: string }[] = [{ id: "today", label: "Today" }, { id: "week", label: "7 days" }, { id: "month", label: "Month" }, { id: "all", label: "All time" }];
const WORDS: Record<Period, string> = { today: "Today", week: "Today and the six days before", month: "This calendar month", all: "Every run logged" };

export function Deliveries() {
  const db = useData();
  const mine = useMe().role === "driver";
  const [period, setPeriod] = useState<Period>("week");
  const p = performance(db.deliveries, period);
  const pg = usePage(newestFirst(db.deliveries), 8);
  const num = (n?: number) => (n ? n.toLocaleString("en-NG") : <span className="text-ink-3">0</span>);
  return (
    <>
      <PageHeader title={mine ? "My runs" : "Deliveries"} note={mine ? "What you delivered, and to which stores" : "Who delivered what, and to which stores"}>
        <Button onClick={() => download(`akara-deliveries-${today()}.csv`, deliveriesCSV(db))} disabled={!db.deliveries.length}><Download {...icon} />Export CSV</Button>
        <Link href="/deliveries/new" className="press inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-4 font-medium text-white hover:bg-accent-hover md:h-10"><Plus {...icon} />Log a run</Link>
      </PageHeader>
      <WaitingRuns />
      <Card className="mb-4">
        <CardHead title="Delivery performance" note={WORDS[period]}><Segmented label="Period" value={period} onChange={setPeriod} options={PERIODS} /></CardHead>
        <div className="grid grid-cols-3 divide-x divide-line border-y border-line">
          <Stat label="Runs" value={p.runs} /><Stat label="Stores" value={<>{p.stores}<span className="text-ink-3">/{p.planned}</span></>} /><Stat label="Units" value={p.units.toLocaleString("en-NG")} />
        </div>
        {p.drivers.length ? (
          <>
            <table className="hidden w-full md:table">
              <thead className="text-[13px] text-ink-3"><tr className="h-11 border-b border-line text-right [&>th]:font-normal"><th className="pl-6 text-left">Driver</th><th>Runs</th><th>Stores</th>{db.products.map((x) => <th key={x.id}>{x.short}</th>)}<th className="pr-6">Units</th></tr></thead>
              <tbody className="fig divide-y divide-line">{p.drivers.map((d) => <tr key={d.driverId} className="h-14 text-right"><td className="pl-6 text-left font-sans"><span className="flex items-center gap-3 font-medium"><Avatar name={d.name} />{d.name}</span></td><td>{d.runs}</td><td>{d.stores}</td>{db.products.map((x) => <td key={x.id} className="text-ink-2">{num(d.byProduct[x.id])}</td>)}<td className="pr-6 font-medium">{d.units.toLocaleString("en-NG")}</td></tr>)}</tbody>
            </table>
            <ul className="divide-y divide-line md:hidden">{p.drivers.map((d) => (
              <li key={d.driverId} className="px-5 py-4"><div className="flex items-center gap-3"><Avatar name={d.name} /><div className="flex-1"><p className="font-medium">{d.name}</p><p className="text-[13px] text-ink-3">{count(d.runs, "run")}, {count(d.stores, "store")}</p></div><p className="fig text-xl">{d.units.toLocaleString("en-NG")}<span className="ml-1 font-sans text-[13px] text-ink-3">units</span></p></div><Units products={db.products} units={d.byProduct} className="mt-3" /></li>
            ))}</ul>
          </>
        ) : <EmptyState title="No runs in this period" note="Pick a longer period, or log a run" />}
      </Card>
      <Card>
        <CardHead title="Delivery log" note={count(db.deliveries.length, "run")} />
        <ul className="divide-y divide-line border-t border-line">{pg.rows.map((d) => <LogRow key={d.id} d={d} products={db.products} />)}</ul>
        {!pg.rows.length && <EmptyState title="No runs logged yet" note="Runs show up here once a driver saves one" />}
        <Pager {...pg} />
      </Card>
    </>
  );
}

export function Units({ products, units, className, light }: { products: Product[]; units: Record<string, number>; className?: string; light?: boolean }) {
  return (
    <dl className={cx("grid grid-cols-5 gap-2", className)}>
      {products.map((p) => <div key={p.id} className="flex min-w-0 flex-col-reverse"><dt className={cx("truncate text-xs", light ? "text-[#f3d5c6]" : "text-ink-3")}>{p.short}</dt><dd className="fig">{units[p.id] ?? 0}</dd></div>)}
    </dl>
  );
}

function LogRow({ d, products }: { d: Delivery; products: Product[] }) {
  const [on, setOn] = useState(false);
  const { askDelete } = useActions();
  return (
    <li>
      <div className="flex items-center pr-2 md:pr-4">
        <button type="button" aria-expanded={on} onClick={() => setOn(!on)} className="grid min-w-0 flex-1 grid-cols-[1fr_auto_16px] items-center gap-x-4 py-3.5 pl-5 text-left md:grid-cols-[104px_1.1fr_1.2fr_150px_90px_16px] md:pl-6">
          <span className="hidden text-ink-2 md:block">{formatDate(d.date)}</span>
          <span className="min-w-0"><span className="block truncate font-medium">{d.driverName}</span><span className="block truncate text-[13px] text-ink-3 md:hidden">{formatDate(d.date)}, {d.route}</span></span>
          <span className="hidden truncate text-ink-2 md:block">{d.route}</span>
          <span className="hidden items-center gap-3 md:flex"><StoreMarks done={d.storesDelivered} planned={d.storesPlanned} /><span className="fig text-[13px] text-ink-3">{d.storesDelivered}/{d.storesPlanned}</span></span>
          <span className="fig text-right">{d.totalUnits}<span className="ml-1 font-sans text-[13px] text-ink-3">units</span><span className="block text-[13px] text-ink-3 md:hidden">{d.storesDelivered} of {d.storesPlanned} stores</span></span>
          <ChevronDown {...icon} className={cx("text-ink-3 transition-transform duration-200", on && "rotate-180")} />
        </button>
        <DeleteButton label={`Delete ${d.driverName}'s run on ${d.route}`} onClick={() => askDelete({ collection: "deliveries", id: d.id, title: "Delete this run?", note: `${d.driverName}, ${d.route}, ${formatDate(d.date)}. Its ${count(d.totalUnits, "unit")} will leave the driver's totals.`, done: "Run deleted" })} />
      </div>
      {on && (
        <ul className="page-in mx-5 mb-4 divide-y divide-line rounded-2xl bg-sunken px-4 md:mx-6">
          {d.stops.map((s, i) => (
            <li key={i} className="grid gap-2 py-3 md:grid-cols-[1fr_360px] md:items-center">
              <span className="flex items-center gap-2.5"><span aria-hidden className={cx("size-2 rounded-full", s.delivered ? "bg-[var(--ch-market)]" : "border border-ink-3")} /><span className={s.delivered ? "" : "text-ink-3"}>{s.name}</span></span>
              {s.delivered ? <Units products={products} units={s.items} /> : <span className="text-[13px] text-ink-3">Skipped</span>}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
