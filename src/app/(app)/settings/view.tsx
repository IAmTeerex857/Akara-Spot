"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { useActions } from "@/components/actions";
import { ThemeToggle } from "@/components/shell";
import { Button, Card, CardHead, Field, Input, MoneyInput, PageHeader, Problem, icon, useSave } from "@/components/ui";
import { download } from "@/lib/csv";
import { formatDate, today } from "@/lib/dates";
import { isOffice, useMe } from "@/lib/me";
import { type Deleted, fullBackup, recentlyDeleted, savePrices, setDeleted, useData } from "@/lib/store";
import { changePassword } from "./actions";
import { Team } from "./team";
import { Replies } from "./replies";

export function Settings() {
  const me = useMe();
  const owner = me.role === "owner";
  return (
    <>
      <PageHeader title="Settings" note={me.email} />
      <div className="grid max-w-3xl gap-4">
        {owner && <Prices />}
        {owner && <Replies />}
        {owner && <Team />}
        <Password />
        <Card className="flex flex-wrap items-center justify-between gap-4 p-5 md:px-6"><div><h2 className="text-base">Appearance</h2><p className="text-[13px] text-ink-3">Follows your device until you choose</p></div><div className="w-full sm:w-60"><ThemeToggle /></div></Card>
        {owner && <Trash />}
        {owner && <Backup />}
        {/* The naira rate is free in return for this link. */}
        {isOffice(me) && <p className="px-5 text-[13px] text-ink-3 md:px-6">Naira street rate from <a href="https://tradenaira.com" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-ink">tradeNAIRA</a></p>}
      </div>
    </>
  );
}

function Prices() {
  const { products } = useData();
  const { toast } = useActions();
  // Only what was typed is kept here, so someone else's change still shows in the other boxes.
  const [typed, setTyped] = useState<Record<string, { retailPrice?: number; wholesalePrice?: number }>>({});
  const [error, setError] = useState(false);
  const { busy, problem, run } = useSave();
  const draft = products.map((p) => ({ ...p, ...typed[p.id] }));
  const changed = draft.filter((d, i) => d.retailPrice !== products[i].retailPrice || d.wholesalePrice !== products[i].wholesalePrice);
  const set = (id: string, patch: object) => { setError(false); setTyped((t) => ({ ...t, [id]: { ...t[id], ...patch } })); };
  const grid = "grid grid-cols-[minmax(0,1fr)_104px_104px] items-center gap-3 border-b border-line md:grid-cols-[minmax(0,1fr)_150px_150px]";
  return (
    <Card>
      <CardHead title="Prices" note="Used for new orders. Past orders keep the price they were sold at" />
      <div className="px-5 pb-5 md:px-6">
        <div className={`${grid} pb-2 text-[13px] text-ink-3`}><span>Product</span><span>Retail</span><span>Wholesale</span></div>
        {draft.map((p) => (
          <div key={p.id} className={`${grid} py-2.5`}>
            <span className="font-medium">{p.name}</span>
            <MoneyInput aria-label={`${p.name} retail price`} aria-invalid={error && !p.retailPrice ? true : undefined} value={p.retailPrice} onChange={(retailPrice) => set(p.id, { retailPrice })} />
            <MoneyInput aria-label={`${p.name} wholesale price`} aria-invalid={error && !p.wholesalePrice ? true : undefined} value={p.wholesalePrice} onChange={(wholesalePrice) => set(p.id, { wholesalePrice })} />
          </div>
        ))}
        {error && <p role="alert" className="mt-3 text-[13px] text-bad">Every price needs to be above zero</p>}
        <Problem className="mt-3">{problem}</Problem>
        <div className="mt-4 flex flex-wrap justify-between gap-2">
          <Button onClick={() => draft.forEach((p) => set(p.id, { wholesalePrice: Math.round(p.retailPrice * 0.8) }))}>Set wholesale to 80% of retail</Button>
          <Button variant="primary" disabled={!changed.length || busy} onClick={async () => { if (draft.some((p) => !p.retailPrice || !p.wholesalePrice)) return setError(true); if (await run(() => savePrices(changed))) { setTyped({}); toast("Prices saved for new orders"); } }}>{busy ? "Saving" : "Save prices"}</Button>
        </div>
      </div>
    </Card>
  );
}

function Password() {
  const { toast } = useActions();
  const { busy, problem, run } = useSave();
  const [v, setV] = useState({ current: "", next: "" });
  return (
    <Card>
      <CardHead title="Your password" note="Changing it signs you out on your other devices" />
      <form className="grid gap-4 px-5 pb-5 md:px-6" onSubmit={async (e) => {
        e.preventDefault();
        if (await run(async () => { const r = await changePassword(v.current, v.next).catch(() => ({ ok: false as const, error: "No connection. Check your signal, then try again" })); if (!r.ok) throw new Error(r.error); })) { setV({ current: "", next: "" }); toast("Password changed"); }
      }}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Current password">{(p) => <Input {...p} type="password" autoComplete="current-password" required value={v.current} onChange={(e) => setV({ ...v, current: e.target.value })} />}</Field>
          <Field label="New password" hint="At least 8 characters">{(p) => <Input {...p} type="password" autoComplete="new-password" required minLength={8} value={v.next} onChange={(e) => setV({ ...v, next: e.target.value })} />}</Field>
        </div>
        <Problem>{problem}</Problem>
        <Button type="submit" className="justify-self-start" disabled={busy || !v.current || !v.next}>{busy ? "Saving" : "Change password"}</Button>
      </form>
    </Card>
  );
}

const KIND = { orders: "Order", customers: "Customer", markets: "Market", expenses: "Expense", drivers: "Driver", routes: "Route", deliveries: "Run" };
function Trash() {
  const { toast } = useActions();
  const [list, setList] = useState<Deleted[] | null>(null);
  const { busy, problem, run } = useSave();
  return (
    <Card>
      <CardHead title="Deleted records" note="Nothing is lost for good. Restore anything deleted by mistake"><Button size="sm" disabled={busy} onClick={() => run(async () => setList(await recentlyDeleted()))}>{list ? "Refresh" : "Show"}</Button></CardHead>
      <Problem className="mx-5 mb-4 md:mx-6">{problem}</Problem>
      {list && (
        <ul className="divide-y divide-line border-t border-line">
          {list.map((d) => (
            <li key={d.id} className="flex items-center gap-3 px-5 py-3 md:px-6"><div className="min-w-0 flex-1"><p className="truncate font-medium">{d.label}</p><p className="text-[13px] text-ink-3">{KIND[d.collection]}, deleted {formatDate(today(new Date(d.at))).replace(/^[TY]/, (c) => c.toLowerCase())}</p></div>
              <Button size="sm" disabled={busy} onClick={() => run(async () => { await setDeleted(d.collection, d.id, false); setList((l) => l!.filter((x) => x.id !== d.id)); toast(`${KIND[d.collection]} restored`); })}>Restore</Button></li>
          ))}
          {!list.length && <li className="px-5 py-4 text-ink-3 md:px-6">Nothing has been deleted</li>}
        </ul>
      )}
    </Card>
  );
}

function Backup() {
  const { busy, problem, run } = useSave();
  return (
    <Card className="p-5 md:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4"><div className="min-w-0 flex-1 basis-64"><h2 className="text-base">Backup</h2><p className="text-[13px] text-ink-3">A copy is kept every night for 30 days. Download your own now and then, and keep it somewhere safe</p></div>
        <Button disabled={busy} onClick={() => run(async () => download(`akara-backup-${today()}.json`, await fullBackup(), "application/json"))}><Download {...icon} />{busy ? "Preparing" : "Download everything"}</Button></div>
      <Problem className="mt-3">{problem}</Problem>
    </Card>
  );
}
