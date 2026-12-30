"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { useActions } from "@/components/actions";
import { Tick } from "@/components/forms";
import { Button, Card, CardHead, Field, IconButton, Input, MoneyInput, Problem, icon, useSave } from "@/components/ui";
import { saveShop, useData } from "@/lib/store";
import type { Area } from "@/lib/types";

/** WhatsApp shows ten rows in a list, and one is for somewhere else. */
const MOST = 9;
/** The automatic answers on WhatsApp: on or off, where we deliver, and the bank details customers get. */
export function Replies() {
  const { shop } = useData();
  const { toast } = useActions();
  const turn = useSave(), keep = useSave();
  // Only what was typed is kept here, so someone else's change still shows until then.
  const [typed, setTyped] = useState<{ areas?: Area[]; bank?: string }>({});
  const [error, setError] = useState<string>();
  const areas = typed.areas ?? shop.areas, bank = typed.bank ?? shop.bank;
  const change = (v: Area[]) => { setError(undefined); setTyped((t) => ({ ...t, areas: v })); };
  const edit = (id: string, patch: Partial<Area>) => change(areas.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  const save = async () => {
    const tidy = areas.map((a) => ({ ...a, name: a.name.trim(), places: a.places.trim() }));
    if (tidy.some((a) => !a.name)) return setError("Every area needs a name");
    if (!tidy.length) return setError("Keep at least one area");
    if (await keep.run(() => saveShop({ ...(typed.areas && { areas: tidy }), ...(typed.bank !== undefined && { bank: bank.trim() }) }))) { setTyped({}); toast("Saved. Customers see it straight away"); }
  };
  return (
    <Card>
      <CardHead title="WhatsApp replies" note="Customers can order by themselves. You still approve every order" />
      <label className="flex items-center gap-3 border-y border-line px-5 py-4 md:px-6">
        <Tick on={shop.repliesOn} label="Answer customers automatically" onChange={() => { if (!turn.busy) void turn.run(() => saveShop({ repliesOn: !shop.repliesOn })).then((ok) => ok && toast(shop.repliesOn ? "Automatic replies are off" : "Automatic replies are on")); }} />
        <span><span className="block font-medium">Answer customers automatically</span><span className="block text-[13px] text-ink-3">When this is off, messages just wait for you on the WhatsApp page</span></span>
      </label>
      <Problem className="mx-5 mt-4 md:mx-6">{turn.problem}</Problem>
      <div className="grid gap-5 p-5 md:px-6">
        <fieldset>
          <legend className="text-[13px] font-medium">Delivery areas and fees</legend>
          <ul className="divide-y divide-line">
            {areas.map((a) => (
              <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_104px_44px] items-center gap-2 py-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_112px_36px]">
                <Input aria-label="Area name" placeholder="Area" maxLength={24} value={a.name} onChange={(e) => edit(a.id, { name: e.target.value })} />
                <Input aria-label={`Places in ${a.name || "this area"}`} placeholder="Places it covers" maxLength={60} className="max-md:order-1 max-md:col-span-3" value={a.places} onChange={(e) => edit(a.id, { places: e.target.value })} />
                <MoneyInput aria-label={`Fee for ${a.name || "this area"}`} value={a.fee} onChange={(n) => edit(a.id, { fee: Math.min(n, 100_000) })} />
                <IconButton label={`Remove ${a.name || "this area"}`} onClick={() => change(areas.filter((x) => x.id !== a.id))}><X {...icon} /></IconButton>
              </li>
            ))}
          </ul>
          {areas.length < MOST && <Button size="sm" onClick={() => change([...areas, { id: crypto.randomUUID().slice(0, 8), name: "", places: "", fee: 0 }])}><Plus {...icon} />Add area</Button>}
          {areas.length > 0 && areas.every((a) => !a.fee) && <p className="mt-2 text-[13px] text-ink-3">Every fee is zero, so customers are told delivery is free and are not asked for their area</p>}
          {error && <p role="alert" className="mt-2 text-[13px] text-bad">{error}</p>}
        </fieldset>
        <Field label="Bank details for transfers in naira" optional hint="Sent only after you approve an order. Leave empty to stop offering bank transfer">
          {(p) => <textarea {...p} rows={4} maxLength={400} value={bank} onChange={(e) => setTyped((t) => ({ ...t, bank: e.target.value }))} className="w-full resize-y rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-base text-ink hover:border-ink-3 focus:border-accent-ink focus:outline-2 focus:outline-accent-ink/25 md:text-sm" />}
        </Field>
        <Problem>{keep.problem}</Problem>
        <Button variant="primary" className="justify-self-end" disabled={keep.busy || (!typed.areas && typed.bank === undefined)} onClick={save}>{keep.busy ? "Saving" : "Save"}</Button>
      </div>
    </Card>
  );
}
