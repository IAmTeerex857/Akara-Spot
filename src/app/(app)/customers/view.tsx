"use client";

import { useMemo, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { useActions } from "@/components/actions";
import { Avatar, Button, Card, DeleteButton, EmptyState, IconButton, PageHeader, Pager, SearchInput, icon, usePage } from "@/components/ui";
import { byName, count, delivered, sum } from "@/lib/calc";
import { useMoney } from "@/lib/currency";
import { useData } from "@/lib/store";

export function Customers() {
  const { customers, orders } = useData();
  const { amount } = useMoney();
  const { open, askDelete } = useActions();
  const [q, setQ] = useState("");
  const rows = useMemo(() => byName(customers).filter((c) => `${c.name} ${c.phone} ${c.notes}`.toLowerCase().includes(q.trim().toLowerCase())).map((c) => {
    const mine = orders.filter((o) => o.channel !== "market" && (o.partyId === c.id || o.party === c.name));
    return { c, orders: mine.length, spent: sum(delivered(mine).map((o) => o.total)) };
  }), [customers, orders, q]);
  const pg = usePage(rows, 12);
  return (
    <>
      <PageHeader title="Customers" note={count(customers.length, "saved customer")}><Button variant="primary" onClick={() => open({ t: "customer" })}><Plus {...icon} />Add customer</Button></PageHeader>
      <Card>
        <div className="border-b border-line p-5 md:px-6 md:py-4"><SearchInput label="Search customers" value={q} onChange={(v) => { setQ(v); pg.setPage(0); }} className="sm:w-72" /></div>
        <ul className="divide-y divide-line">
          {pg.rows.map(({ c, orders: n, spent }) => (
            <li key={c.id} className="flex items-center gap-3 py-3 pl-5 pr-2 md:pl-6 md:pr-4">
              <Avatar name={c.name} />
              <div className="grid min-w-0 flex-1 gap-x-6 md:grid-cols-[1.2fr_1fr_1.4fr] md:items-center"><p className="truncate font-medium">{c.name}</p><p className="fig truncate text-[13px] text-ink-3 md:text-sm">{c.phone || "No phone"}</p><p className="truncate text-[13px] text-ink-3 max-md:empty:hidden md:text-sm">{c.notes}</p></div>
              <p className="shrink-0 text-right md:w-24"><span className="fig block">{amount(spent)}</span><span className="block text-[13px] text-ink-3">{count(n, "order")}</span></p>
              <span className="flex md:pl-4"><IconButton label={`Edit ${c.name}`} onClick={() => open({ t: "customer", rec: c })}><Pencil {...icon} /></IconButton>
              <DeleteButton label={`Delete ${c.name}`} className="max-md:-ml-2" onClick={() => askDelete({ collection: "customers", id: c.id, title: `Delete ${c.name}?`, note: "Past orders keep this name.", done: "Customer deleted" })} /></span>
            </li>
          ))}
        </ul>
        {!pg.rows.length && <EmptyState title={customers.length ? "No customers match" : "No customers yet"} note="Saved names show up as suggestions in the order form" />}
        <Pager {...pg} />
      </Card>
    </>
  );
}
