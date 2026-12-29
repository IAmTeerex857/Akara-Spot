"use client";

import { type ReactNode, useState } from "react";
import { Check } from "lucide-react";
import { byName } from "@/lib/calc";
import { useMoney } from "@/lib/currency";
import { today } from "@/lib/dates";
import { newId, save as store, useData } from "@/lib/store";
import { type Customer, type Driver, EXPENSE_CATEGORIES, type Expense, type ExpenseCategory, type Market, type Route, TERMS, type Terms } from "@/lib/types";
import { useActions } from "./actions";
import { Button, Dialog, Field, Input, MoneyInput, Problem, Select, cx, useSave } from "./ui";

/** Shared frame: keeps the draft in memory, shows the required-field error, saves, then closes. */
function useDraft<T extends object>(initial: T) {
  const [v, setV] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<keyof T, string>>>({});
  const set = (patch: Partial<T>) => {
    setV((x) => ({ ...x, ...patch }));
    setDirty(true);
    setErrors((e) => { const n = { ...e }; for (const k of Object.keys(patch)) delete n[k as keyof T]; return n; });
  };
  const check = (e: Partial<Record<keyof T, string | false>>) => {
    const bad = Object.fromEntries(Object.entries(e).filter(([, m]) => m)) as typeof errors;
    setErrors(bad);
    return Object.keys(bad).length === 0;
  };
  return { v, set, dirty, errors, check };
}
function Frame({ title, dirty, onClose, onSave, children }: { title: string; dirty: boolean; onClose: () => void; onSave: () => Promise<boolean>; children: ReactNode }) {
  const { busy, problem, run } = useSave();
  const submit = async (close: () => void) => {
    let saved = false;
    if ((await run(async () => { saved = await onSave(); })) && saved) close();
  };
  return (
    <Dialog title={title} dirty={dirty} onClose={onClose} footer={(close) => <><Problem className="mb-3">{problem}</Problem><Button variant="primary" size="lg" className="w-full" disabled={busy} onClick={() => submit(close)}>{busy ? "Saving" : "Save"}</Button></>}>
      {(close) => (
        <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); void submit(close); }}>
          {children}
          <button type="submit" hidden />
        </form>
      )}
    </Dialog>
  );
}
/** The id is made once, so saving again after a dropped reply cannot add the record twice. */
const useBase = (r?: { id: string; createdAt: number }) => useState(() => ({ id: r?.id ?? newId(), createdAt: r?.createdAt ?? Date.now() }))[0];

export function CustomerForm({ rec, onClose }: { rec?: Customer; onClose: () => void }) {
  const { toast } = useActions();
  const { v, set, dirty, errors, check } = useDraft({ name: rec?.name ?? "", phone: rec?.phone ?? "", notes: rec?.notes ?? "" });
  const base = useBase(rec);
  const save = async () => {
    if (!check({ name: !v.name.trim() && "Enter the customer's name" })) return false;
    await store("customers", { ...base, name: v.name.trim(), phone: v.phone.trim(), notes: v.notes.trim() }, !rec);
    toast(rec ? "Customer updated" : "Customer added");
    return true;
  };
  return (
    <Frame title={rec ? "Edit customer" : "Add customer"} dirty={dirty} onClose={onClose} onSave={save}>
      <Field label="Name" error={errors.name}>{(p) => <Input {...p} autoFocus value={v.name} onChange={(e) => set({ name: e.target.value })} />}</Field>
      <Field label="Phone" optional>{(p) => <Input {...p} type="tel" value={v.phone} onChange={(e) => set({ phone: e.target.value })} />}</Field>
      <Field label="Notes" optional>{(p) => <Input {...p} placeholder="Prefers delivery" value={v.notes} onChange={(e) => set({ notes: e.target.value })} />}</Field>
    </Frame>
  );
}

export function MarketForm({ rec, onClose }: { rec?: Market; onClose: () => void }) {
  const { toast } = useActions();
  const { v, set, dirty, errors, check } = useDraft({ name: rec?.name ?? "", contact: rec?.contact ?? "", phone: rec?.phone ?? "", location: rec?.location ?? "", terms: rec?.terms ?? ("Cash on delivery" as Terms) });
  const base = useBase(rec);
  const save = async () => {
    if (!check({ name: !v.name.trim() && "Enter the market's name" })) return false;
    await store("markets", { ...base, ...v, name: v.name.trim(), contact: v.contact.trim(), phone: v.phone.trim(), location: v.location.trim() }, !rec);
    toast(rec ? "Market updated" : "Market added");
    return true;
  };
  return (
    <Frame title={rec ? "Edit market" : "Add market"} dirty={dirty} onClose={onClose} onSave={save}>
      <Field label="Name" error={errors.name}>{(p) => <Input {...p} autoFocus placeholder="Mile 12 Market, Stall 14" value={v.name} onChange={(e) => set({ name: e.target.value })} />}</Field>
      <Field label="Contact person" optional>{(p) => <Input {...p} value={v.contact} onChange={(e) => set({ contact: e.target.value })} />}</Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Phone" optional>{(p) => <Input {...p} type="tel" value={v.phone} onChange={(e) => set({ phone: e.target.value })} />}</Field>
        <Field label="Location" optional>{(p) => <Input {...p} value={v.location} onChange={(e) => set({ location: e.target.value })} />}</Field>
      </div>
      <Field label="Terms">{(p) => <Select {...p} value={v.terms} onChange={(e) => set({ terms: e.target.value as Terms })}>{TERMS.map((t) => <option key={t}>{t}</option>)}</Select>}</Field>
    </Frame>
  );
}

export function ExpenseForm({ rec, onClose }: { rec?: Expense; onClose: () => void }) {
  const { toast } = useActions();
  const { about } = useMoney();
  const { v, set, dirty, errors, check } = useDraft({ desc: rec?.desc ?? "", category: rec?.category ?? ("Ingredients" as ExpenseCategory), amount: rec?.amount ?? 0, date: rec?.date ?? today() });
  const base = useBase(rec);
  const save = async () => {
    if (!check({ desc: !v.desc.trim() && "Say what the money was spent on", amount: v.amount < 1 && "Enter an amount above zero", date: !v.date && "Pick a date" })) return false;
    await store("expenses", { ...base, ...v, desc: v.desc.trim() }, !rec);
    toast(rec ? "Expense updated" : "Expense added");
    return true;
  };
  return (
    <Frame title={rec ? "Edit expense" : "Add expense"} dirty={dirty} onClose={onClose} onSave={save}>
      <Field label="Description" error={errors.desc}>{(p) => <Input {...p} autoFocus placeholder="Flour, 3 bags" value={v.desc} onChange={(e) => set({ desc: e.target.value })} />}</Field>
      <Field label="Amount" hint={about(v.amount)} error={errors.amount}>{(p) => <MoneyInput {...p} value={v.amount} onChange={(amount) => set({ amount })} />}</Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Category">{(p) => <Select {...p} value={v.category} onChange={(e) => set({ category: e.target.value as ExpenseCategory })}>{EXPENSE_CATEGORIES.map((t) => <option key={t}>{t}</option>)}</Select>}</Field>
        <Field label="Date" error={errors.date}>{(p) => <Input {...p} type="date" max={today()} value={v.date} onChange={(e) => set({ date: e.target.value })} />}</Field>
      </div>
    </Frame>
  );
}

export function DriverForm({ rec, onClose }: { rec?: Driver; onClose: () => void }) {
  const { toast } = useActions();
  const { v, set, dirty, errors, check } = useDraft({ name: rec?.name ?? "", phone: rec?.phone ?? "" });
  const base = useBase(rec);
  const save = async () => {
    if (!check({ name: !v.name.trim() && "Enter the driver's name" })) return false;
    await store("drivers", { ...base, name: v.name.trim(), phone: v.phone.trim() }, !rec);
    toast(rec ? "Driver updated" : "Driver added");
    return true;
  };
  return (
    <Frame title={rec ? "Edit driver" : "Add driver"} dirty={dirty} onClose={onClose} onSave={save}>
      <Field label="Name" error={errors.name}>{(p) => <Input {...p} autoFocus value={v.name} onChange={(e) => set({ name: e.target.value })} />}</Field>
      <Field label="Phone" optional>{(p) => <Input {...p} type="tel" value={v.phone} onChange={(e) => set({ phone: e.target.value })} />}</Field>
    </Frame>
  );
}

export function RouteForm({ rec, onClose }: { rec?: Route; onClose: () => void }) {
  const { markets, drivers } = useData();
  const { toast } = useActions();
  const { v, set, dirty, errors, check } = useDraft({
    name: rec?.name ?? "", area: rec?.area ?? "", driverId: rec?.driverId ?? "",
    picked: rec?.stops.flatMap((s) => (s.marketId ? [s.marketId] : [])) ?? [],
    typed: rec?.stops.filter((s) => !s.marketId).map((s) => s.name).join(", ") ?? "",
  });
  const base = useBase(rec);
  const save = async () => {
    const typed = [...new Set(v.typed.split(",").map((s) => s.trim()).filter(Boolean))].map((name) => ({ name }));
    const chosen = v.picked.flatMap((id) => { const m = markets.find((x) => x.id === id); return m ? [{ name: m.name, marketId: id }] : []; });
    const stops = [...chosen, ...typed];
    if (!check({ name: !v.name.trim() && "Enter the route's name", picked: !stops.length && "A route needs at least one store" })) return false;
    await store("routes", { ...base, name: v.name.trim(), area: v.area.trim(), driverId: v.driverId || undefined, stops }, !rec);
    toast(rec ? "Route updated" : "Route added");
    return true;
  };
  return (
    <Frame title={rec ? "Edit route" : "Add route"} dirty={dirty} onClose={onClose} onSave={save}>
      <Field label="Name" error={errors.name}>{(p) => <Input {...p} autoFocus value={v.name} onChange={(e) => set({ name: e.target.value })} />}</Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Area" optional>{(p) => <Input {...p} value={v.area} onChange={(e) => set({ area: e.target.value })} />}</Field>
        <Field label="Driver">{(p) => <Select {...p} value={v.driverId} onChange={(e) => set({ driverId: e.target.value })}><option value="">Unassigned</option>{byName(drivers).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>}</Field>
      </div>
      <fieldset>
        <legend className="mb-1.5 text-[13px] font-medium">Stores from your markets</legend>
        <ul className="max-h-64 divide-y divide-line overflow-y-auto rounded-2xl border border-line">
          {byName(markets).map((m) => {
            const on = v.picked.includes(m.id);
            return <li key={m.id}><label className="flex min-h-12 items-center gap-3 px-3 hover:bg-sunken"><Tick on={on} label={m.name} onChange={() => set({ picked: on ? v.picked.filter((x) => x !== m.id) : [...v.picked, m.id] })} /><span className="flex-1">{m.name}</span><span className="text-xs text-ink-3">{m.location}</span></label></li>;
          })}
        </ul>
        {errors.picked && <p role="alert" className="mt-1.5 text-[13px] text-bad">{errors.picked}</p>}
      </fieldset>
      <Field label="Other stores" optional hint="Separate names with commas">{(p) => <Input {...p} value={v.typed} onChange={(e) => set({ typed: e.target.value, picked: v.picked })} />}</Field>
    </Frame>
  );
}

export function Tick({ on, onChange, label, big }: { on: boolean; onChange: () => void; label: string; big?: boolean }) {
  return (
    <span className={cx("relative grid shrink-0 place-items-center", big ? "size-7" : "size-5")}>
      <input type="checkbox" checked={on} onChange={onChange} aria-label={label} className="peer absolute inset-0 cursor-pointer appearance-none rounded-lg border border-line-strong bg-surface transition-colors checked:border-accent checked:bg-accent" />
      <Check aria-hidden size={big ? 18 : 14} strokeWidth={2.5} className="pointer-events-none relative scale-50 text-white opacity-0 transition-[transform,opacity] duration-150 peer-checked:scale-100 peer-checked:opacity-100" />
    </span>
  );
}
