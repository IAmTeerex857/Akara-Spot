"use client";

import { useMemo, useState } from "react";
import { Download, Pencil, Plus } from "lucide-react";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { useActions } from "@/components/actions";
import { PaymentBadge, channelColor, channelLabel, itemsText } from "@/components/orders";
import { Button, Card, DeleteButton, Dot, EmptyState, IconButton, PageHeader, Pager, SearchInput, Segmented, icon, usePage } from "@/components/ui";
import { count, creditOf, newestFirst, statusOf, sum } from "@/lib/calc";
import { useMoney } from "@/lib/currency";
import { download, ordersCSV } from "@/lib/csv";
import { formatDate, today } from "@/lib/dates";
import { useMe } from "@/lib/me";
import { useData } from "@/lib/store";
import { type Channel, type Order, type OrderStatus, STATUSES } from "@/lib/types";

export function Orders({ q: q0, status: s0 }: { q: string; status: OrderStatus | "all" }) {
  const db = useData();
  const { amount } = useMoney();
  const { open, askDelete } = useActions();
  const money = useMe().role === "owner" || db.staffSeeFinancials;
  const [q, setQ] = useState(q0);
  const [channel, setChannel] = useState<Channel | "all">("all");
  const [status, setStatus] = useState(s0);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return newestFirst(db.orders).filter((o) => (channel === "all" || o.channel === channel) && (status === "all" || statusOf(o) === status) && (!s || o.party.toLowerCase().includes(s) || itemsText(o).toLowerCase().includes(s)));
  }, [db.orders, q, channel, status]);
  const pg = usePage(list);
  const owing = sum(list.map(creditOf)), booked = sum(list.filter((o) => o.pre).map((o) => o.total));
  const del = (o: Order) => askDelete({ collection: "orders", id: o.id, title: "Delete this order?", note: `${o.party}, ${amount(o.total)}. Your totals will change to match.`, done: "Order deleted" });
  const filter = <T,>(f: (v: T) => void) => (v: T) => { f(v); pg.setPage(0); };

  return (
    <>
      <PageHeader title="Orders" note={`${count(list.length, "order")}${money ? ` worth ${amount(sum(list.map((o) => o.total)))}` : ""}${owing ? `, ${amount(owing)} still owed` : ""}${booked && booked !== sum(list.map((o) => o.total)) ? `, ${amount(booked)} pre-ordered` : ""}`}>
        <Button onClick={() => download(`akara-orders-${today()}.csv`, ordersCSV(db, list))} disabled={!list.length}><Download {...icon} />Export CSV</Button>
        <Button onClick={() => open({ t: "quick" })} className="max-md:hidden"><WhatsAppIcon {...icon} />Add from WhatsApp</Button>
        <Button variant="primary" onClick={() => open({ t: "order" })}><Plus {...icon} />New order</Button>
      </PageHeader>
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-5 md:px-6 md:py-4">
          <Segmented label="Channel" value={channel} onChange={filter(setChannel)} options={[{ id: "all", label: "All" }, { id: "walk-in", label: "Walk-in" }, { id: "direct", label: "Direct" }, { id: "market", label: "Market" }]} />
          <Segmented<OrderStatus | "all"> label="Status" value={status} onChange={filter(setStatus)} options={[{ id: "all", label: "All" }, ...STATUSES]} />
          <SearchInput label="Search orders" value={q} onChange={filter(setQ)} className="w-full sm:ml-auto sm:w-60" />
        </div>
        {pg.rows.length ? (
          <>
            <table className="hidden w-full table-fixed md:table">
              <thead className="text-left text-[13px] text-ink-3"><tr className="h-11 border-b border-line [&>th]:font-normal"><th className="w-28 pl-6">Date</th><th className="w-28">Channel</th><th>Customer or market</th><th className="hidden xl:table-cell">Items</th><th className="w-28 text-right">Total</th><th className="w-40 pl-6">Status</th><th className="w-28 pr-4"><span className="sr-only">Actions</span></th></tr></thead>
              <tbody className="divide-y divide-line">
                {pg.rows.map((o) => (
                  <tr key={o.id} onClick={() => open({ t: "detail", id: o.id })} className="h-14 cursor-pointer hover:bg-sunken">
                    <td className="pl-6 text-ink-2">{formatDate(o.date)}</td>
                    <td><span className="flex items-center gap-2 text-ink-2"><Dot color={channelColor(o.channel)} />{channelLabel(o.channel)}</span></td>
                    <td className="pr-4"><button type="button" className="block max-w-full truncate rounded font-medium" onClick={(e) => { e.stopPropagation(); open({ t: "detail", id: o.id }); }}>{o.party}</button></td>
                    <td className="hidden truncate pr-4 text-ink-3 xl:table-cell">{itemsText(o)}</td>
                    <td className="fig text-right">{amount(o.total)}</td>
                    <td className="pl-6"><PaymentBadge order={o} /></td>
                    <td className="pr-4" onClick={(e) => e.stopPropagation()}><span className="flex justify-end"><IconButton label={`Edit order for ${o.party}`} onClick={() => open({ t: "order", order: o })}><Pencil {...icon} /></IconButton><DeleteButton staff label={`Delete order for ${o.party}`} onClick={() => del(o)} /></span></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="divide-y divide-line md:hidden">
              {pg.rows.map((o) => (
                <li key={o.id} className="flex items-center pr-1">
                  <button type="button" onClick={() => open({ t: "detail", id: o.id })} className="min-w-0 flex-1 py-3.5 pl-5 text-left">
                    <span className="flex items-center justify-between gap-3"><span className="truncate font-medium">{o.party}</span><span className="fig shrink-0">{amount(o.total)}</span></span>
                    <span className="mt-0.5 block truncate text-[13px] text-ink-3">{itemsText(o)}</span>
                    <span className="mt-2 flex items-center justify-between"><span className="flex items-center gap-2 text-[13px] text-ink-2"><Dot color={channelColor(o.channel)} />{channelLabel(o.channel)}, {formatDate(o.date)}</span><PaymentBadge order={o} /></span>
                  </button>
                  <DeleteButton staff label={`Delete order for ${o.party}`} onClick={() => del(o)} />
                </li>
              ))}
            </ul>
          </>
        ) : <EmptyState title={db.orders.length ? "No orders match" : "No orders yet"} note={db.orders.length ? "Try another name or clear the filters" : "Orders you save show up here"}>{!!db.orders.length && <Button onClick={() => { setQ(""); setChannel("all"); setStatus("all"); }}>Clear filters</Button>}</EmptyState>}
        <Pager {...pg} />
      </Card>
    </>
  );
}
