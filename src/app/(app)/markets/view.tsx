"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { useActions } from "@/components/actions";
import { Badge, Button, Card, DeleteButton, EmptyState, IconButton, PageHeader, Pager, SearchInput, icon, usePage } from "@/components/ui";
import { byName, count, creditOf, delivered, sum } from "@/lib/calc";
import { useMoney } from "@/lib/currency";
import { useData } from "@/lib/store";

export function Markets() {
  const { markets, orders } = useData();
  const { amount } = useMoney();
  const { open, askDelete } = useActions();
  const [q, setQ] = useState("");
  const rows = useMemo(() => byName(markets).filter((m) => `${m.name} ${m.contact} ${m.location}`.toLowerCase().includes(q.trim().toLowerCase())).map((m) => {
    const mine = orders.filter((o) => o.channel === "market" && (o.partyId === m.id || o.party === m.name));
    return { m, owed: sum(mine.map(creditOf)), total: sum(delivered(mine).map((o) => o.total)) };
  }), [markets, orders, q]);
  const pg = usePage(rows, 12);
  const owing = rows.filter((r) => r.owed > 0);
  return (
    <>
      <PageHeader title="Markets" note={owing.length ? `${count(owing.length, "market")} owe ${amount(sum(owing.map((r) => r.owed)))}` : count(markets.length, "saved market")}><Button variant="primary" onClick={() => open({ t: "market" })}><Plus {...icon} />Add market</Button></PageHeader>
      <Card>
        <div className="border-b border-line p-5 md:px-6 md:py-4"><SearchInput label="Search markets" value={q} onChange={(v) => { setQ(v); pg.setPage(0); }} className="sm:w-72" /></div>
        <ul className="divide-y divide-line">
          {pg.rows.map(({ m, owed, total }) => (
            <li key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 py-3.5 pl-5 pr-2 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_150px_130px_auto] md:pl-6 md:pr-4">
              <div className="min-w-0"><p className="truncate font-medium">{m.name}</p><p className="truncate text-[13px] text-ink-3">{m.location || "No location"}</p></div>
              <div className="hidden min-w-0 md:block"><p className="truncate">{m.contact || "No contact"}</p><p className="fig truncate text-[13px] text-ink-3">{m.phone}</p></div>
              <span className="max-md:col-start-1 max-md:row-start-2"><Badge>{m.terms}</Badge></span>
              <Link href={`/orders?q=${encodeURIComponent(m.name)}`} className="rounded-lg pr-3 text-right md:pr-0" aria-label={`Orders for ${m.name}, ${owed ? `${amount(owed)} owed` : "nothing owed"}`}>
                <span className={owed ? "fig block text-accent-ink" : "fig block text-ink-3"}>{owed ? `${amount(owed)} owed` : "Nothing owed"}</span><span className="fig block text-[13px] text-ink-3">{amount(total)} total</span>
              </Link>
              <span className="flex justify-end max-md:col-start-2 max-md:row-start-2 md:pl-4"><IconButton label={`Edit ${m.name}`} onClick={() => open({ t: "market", rec: m })}><Pencil {...icon} /></IconButton>
              <DeleteButton label={`Delete ${m.name}`} onClick={() => askDelete({ collection: "markets", id: m.id, title: `Delete ${m.name}?`, note: owed ? `It still owes ${amount(owed)}. Its orders and that balance stay in Orders.` : "Past orders and runs keep this name.", done: "Market deleted" })} /></span>
            </li>
          ))}
        </ul>
        {!pg.rows.length && <EmptyState title={markets.length ? "No markets match" : "No markets yet"} note="Saved markets show up in the order form and as route stops" />}
        <Pager {...pg} />
      </Card>
    </>
  );
}
