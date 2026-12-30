"use client";

import { useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import { byName, count, orderTotal, sum } from "@/lib/calc";
import { useMoney } from "@/lib/currency";
import { today } from "@/lib/dates";
import { lira } from "@/lib/money";
import { newId, saveOrder, useData } from "@/lib/store";
import { CHANNELS, type Channel, type PaymentStatus } from "@/lib/types";
import { useActions } from "./actions";
import type { OrderSource } from "./orders";
import { PartyInput } from "./party";
import { Button, Dialog, Field, IconButton, Input, Problem, QtyInput, Rolling, Segmented, icon, useSave } from "./ui";

interface Draft { id: string; message: string; party: string; partyId?: string; channel: Channel; qty: Record<string, number>; payment: PaymentStatus; missed: string[]; simple?: boolean; open: boolean; error?: string }

/** Several orders from one paste, checked together. Each is saved on its own, so one that fails never holds back the rest. */
export function BatchForm({ list, onClose }: { list: OrderSource[]; onClose: () => void }) {
  const { products, customers, markets } = useData();
  const { toast } = useActions();
  const { about } = useMoney();
  const { busy, problem, run } = useSave();
  const [date, setDate] = useState(today);
  const [rows, setRows] = useState<Draft[]>(() => list.map((o) => ({
    id: newId(), message: o.message, party: o.party, partyId: o.partyId, channel: o.channel, qty: Object.fromEntries(o.items.map((i) => [i.productId, i.qty])),
    payment: o.channel === "market" ? "pending" : "paid", missed: o.missed ?? [], simple: o.simple, open: !o.items.length,
  })));
  const options = useMemo(() => byName([...customers.map((c) => ({ id: c.id, name: c.name, note: undefined as string | undefined })), ...markets.map((m) => ({ id: m.id, name: m.name, note: "Market" }))]), [customers, markets]);
  const edit = (id: string, patch: Partial<Draft>) => setRows((l) => l.map((r) => (r.id === id ? { ...r, error: undefined, ...patch } : r)));
  const itemsOf = (r: Draft) => products.filter((p) => r.qty[p.id] > 0).map((p) => ({ productId: p.id, name: p.name, qty: r.qty[p.id], unitPrice: r.channel === "market" ? p.wholesalePrice : p.retailPrice }));
  const ready = rows.filter((r) => itemsOf(r).length), empty = rows.length - ready.length;
  const total = sum(ready.map((r) => orderTotal(itemsOf(r))));

  const save = async (close: () => void) => {
    const nameless = ready.filter((r) => r.channel === "market" && !r.party.trim());
    if (nameless.length) return setRows((l) => l.map((r) => (nameless.some((n) => n.id === r.id) ? { ...r, error: "Choose or type the market this order is for" } : r)));
    let saved = 0;
    const ok = await run(async () => {
      if (!date) throw new Error("Pick a date");
      for (const r of ready) {
        // The id stays with the row, so trying again after a dropped reply cannot save it twice.
        try { await saveOrder({ id: r.id, channel: r.channel, date, items: itemsOf(r), party: r.party.trim(), partyId: r.partyId, payment: r.payment }); }
        catch (e) { throw new Error(`${saved ? `${count(saved, "order")} saved. The ones still here are not. ` : ""}${(e as Error).message}`); }
        saved++;
        setRows((l) => l.filter((x) => x.id !== r.id));
      }
    });
    if (!ok) return;
    toast(`${count(saved, "order")} saved, ${lira(total)}`);
    close();
  };

  return (
    <Dialog title={`Check ${count(rows.length, "order")}`} note="Add the names, then save them all together" onClose={onClose} dirty={rows.length > 0} className="md:!w-[560px]"
      footer={(close) => (
        <><Problem className="mb-3">{problem}</Problem><div className="flex items-center justify-between gap-4">
          <div><p className="text-[13px] text-ink-3">Total</p><p className="fig text-2xl leading-8 tracking-[-0.02em]"><Rolling text={lira(total)} /></p>{about(total) && <p className="fig text-[13px] text-ink-3">{about(total)}</p>}</div>
          <Button variant="primary" size="lg" disabled={busy || !ready.length} onClick={() => save(close)}>{busy ? "Saving" : `Save ${count(ready.length, "order")}`}</Button>
        </div>{empty > 0 && <p className="mt-2 text-[13px] text-warn">{count(empty, "line")} without products will not be saved</p>}</>
      )}>
      {() => (
        <div className="grid gap-4">
          <Field label="Date for all of them">{(p) => <Input {...p} type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} />}</Field>
          <ul className="grid gap-3">
            {rows.map((r, n) => {
              const items = itemsOf(r), label = r.party.trim() || `Order ${n + 1}`;
              return (
                <li key={r.id} aria-label={label} className="grid gap-3 rounded-2xl border border-line p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 whitespace-pre-wrap break-words text-ink-2">{r.message}</p>
                    <IconButton label={`Leave out ${label}`} disabled={busy} onClick={() => setRows((l) => l.filter((x) => x.id !== r.id))} className="-mr-2 -mt-2.5 md:-mt-2"><Trash2 {...icon} /></IconButton>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                    <Field label={r.channel === "market" ? "Market" : "Customer"} error={r.error}>
                      {(p) => <PartyInput {...p} value={r.party} options={options} placeholder="Choose or type a name" onChange={(party, partyId) => {
                        // Picking a saved name also says which kind of order it is.
                        const market = partyId ? markets.some((m) => m.id === partyId) : r.channel === "market";
                        const channel: Channel = market ? "market" : r.channel === "market" ? "direct" : r.channel;
                        edit(r.id, { party, partyId, channel, ...(channel !== r.channel && { payment: market ? "pending" : "paid" }) });
                      }} />}
                    </Field>
                    <Segmented label={`Payment for ${label}`} value={r.payment} onChange={(payment) => edit(r.id, { payment })} options={[{ id: "paid", label: "Paid" }, { id: "pending", label: "Pending" }]} />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      {items.length ? <p className="break-words">{items.map((i) => `${i.qty} ${i.name}`).join(", ")}</p> : <p className="text-warn">No products found in this line</p>}
                      {items.length > 0 && <p className="fig text-[13px] text-ink-3">{lira(orderTotal(items))}{r.channel === "market" && ", market prices"}</p>}
                    </div>
                    <Button size="sm" aria-expanded={r.open} onClick={() => edit(r.id, { open: !r.open })}>{r.open ? "Done" : "Change"}</Button>
                  </div>
                  {r.missed.length > 0 && <p className="break-words text-[13px] text-warn">Not on this order: {r.missed.join(", ")}</p>}
                  {r.simple && <p className="text-[13px] text-warn">AI reading was not available, so this may have missed something</p>}
                  {r.open && (
                    <div className="grid gap-3 border-t border-line pt-3">
                      <Segmented full label={`Channel for ${label}`} value={r.channel} options={CHANNELS} onChange={(channel) => edit(r.id, { channel, ...((channel === "market") !== (r.channel === "market") && { partyId: undefined, payment: channel === "market" ? "pending" : "paid" }) })} />
                      <ul className="grid gap-2">
                        {products.map((p) => <li key={p.id} className="flex items-center justify-between gap-3"><div className="min-w-0"><p>{p.name}</p><p className="fig text-[13px] text-ink-3">{lira(r.channel === "market" ? p.wholesalePrice : p.retailPrice)} each</p></div><QtyInput label={`${p.name} for ${label}`} value={r.qty[p.id] ?? 0} onChange={(q) => edit(r.id, { qty: { ...r.qty, [p.id]: q } })} /></li>)}
                      </ul>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Dialog>
  );
}
