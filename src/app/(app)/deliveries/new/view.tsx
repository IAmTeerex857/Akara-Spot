"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ArrowLeft, Plus, X } from "lucide-react";
import { useActions } from "@/components/actions";
import { StoreMarks } from "@/components/charts";
import { Tick } from "@/components/forms";
import { PartyInput } from "@/components/party";
import { WaitingRuns } from "@/components/waiting-runs";
import { Arcs, Button, Card, Field, IconButton, Input, PageHeader, Problem, QtyInput, Rolling, Select, cx, icon, useSave } from "@/components/ui";
import { byName, count, summarizeStops } from "@/lib/calc";
import { today } from "@/lib/dates";
import { useMe } from "@/lib/me";
import { logRun, newId, useData } from "@/lib/store";
import type { DeliveryStop } from "@/lib/types";
import { Units } from "../view";

export function LogRun() {
  const { drivers, routes, markets, products } = useData();
  const { toast } = useActions();
  const me = useMe();
  const [driverId, setDriverId] = useState(me.driverId ?? "");
  const [runId, setRunId] = useState(newId);
  const { busy, problem, run } = useSave();
  const [date, setDate] = useState(today());
  const [routeId, setRouteId] = useState("");
  const [stops, setStops] = useState<DeliveryStop[]>([]);
  const [extra, setExtra] = useState<{ name: string; id?: string }>({ name: "" });
  const [errors, setErrors] = useState<{ driver?: string; stops?: string; extra?: string }>({});
  const top = useRef<HTMLDivElement>(null);
  const t = summarizeStops(stops);
  const ready = stops.length > 0;

  const pickRoute = (id: string) => {
    setRouteId(id);
    setErrors({});
    const r = routes.find((x) => x.id === id);
    setStops(r ? r.stops.map((s) => ({ ...s, delivered: false, items: {} })) : []);
    if (r?.driverId && drivers.some((d) => d.id === r.driverId)) setDriverId(r.driverId);
  };
  const edit = (i: number, f: (s: DeliveryStop) => DeliveryStop) => { setErrors((e) => ({ ...e, stops: undefined })); setStops((l) => l.map((s, n) => (n === i ? f(s) : s))); };
  const addStop = () => {
    const name = extra.name.trim();
    if (!name) return setErrors((e) => ({ ...e, extra: "Type or choose a store" }));
    if (stops.some((s) => s.name.toLowerCase() === name.toLowerCase())) return setErrors((e) => ({ ...e, extra: "That store is already on this run" }));
    setStops((l) => [...l, { name, marketId: extra.id, delivered: false, items: {} }]);
    setExtra({ name: "" });
    setErrors({});
  };
  const save = async () => {
    const driver = drivers.find((d) => d.id === driverId);
    const e = { driver: driver ? undefined : "Choose the driver", stops: t.storesDelivered ? undefined : "Tick at least one store as delivered" };
    setErrors(e);
    if (!driver || e.stops) { top.current?.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    let result = "saved";
    if (!(await run(async () => { result = await logRun({ id: runId, date: date || today(), driverId, driverName: driver.name, route: routes.find((r) => r.id === routeId)?.name ?? "Ad hoc", stops }); }))) return;
    toast(result === "saved" ? `Run saved, ${count(t.totalUnits, "unit")} to ${count(t.storesDelivered, "store")}` : "No signal. The run is kept on this phone and will send itself");
    setRunId(newId());
    // The driver stays selected, ready for the next run.
    setRouteId("");
    setStops([]);
    setErrors({});
    top.current?.scrollIntoView({ block: "start" });
  };

  return (
    <div ref={top} className="scroll-mt-8">
      <Link href="/deliveries" className="press mb-1 inline-flex h-11 items-center gap-1.5 rounded-lg text-ink-3 hover:text-ink md:h-8"><ArrowLeft {...icon} />Deliveries</Link>
      <PageHeader title="Log a run" />
      <WaitingRuns />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="grid min-w-0 gap-4">
          <Card className="grid gap-4 p-5 sm:grid-cols-3 md:p-6">
            <Field label="Route">{(p) => <Select {...p} value={routeId} onChange={(e) => pickRoute(e.target.value)}><option value="">No route (ad hoc)</option>{byName(routes).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select>}</Field>
            <Field label="Driver" error={errors.driver}>{(p) => <Select {...p} disabled={me.role === "driver"} value={driverId} onChange={(e) => { setDriverId(e.target.value); setErrors((x) => ({ ...x, driver: undefined })); }}><option value="">Choose a driver</option>{byName(drivers).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>}</Field>
            <Field label="Date">{(p) => <Input {...p} type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
          </Card>
          <Card>
            <div className="flex items-baseline justify-between p-5 pb-3 md:px-6"><h2 className="text-base">Stores</h2><p className="text-[13px] text-ink-3">{ready ? "Typing a quantity ticks the store" : ""}</p></div>
            {errors.stops && <p role="alert" className="mx-5 mb-3 rounded-xl bg-bad-soft px-3 py-2.5 text-bad md:mx-6">{errors.stops}</p>}
            {ready ? (
              <ul className="divide-y divide-line border-y border-line">
                {stops.map((s, i) => (
                  <li key={`${s.name}-${i}`} className="px-5 py-4 md:px-6">
                    <div className="flex items-center gap-3">
                      <label className="flex min-h-11 min-w-0 flex-1 items-center gap-3"><Tick big on={s.delivered} label={`${s.name} delivered`} onChange={() => edit(i, (x) => ({ ...x, delivered: !x.delivered }))} /><span className="min-w-0 flex-1 truncate font-medium">{s.name}</span></label>
                      <span className={cx("text-[13px]", s.delivered ? "text-accent-ink" : "text-ink-3")}>{s.delivered ? "Delivered" : "Skipped"}</span>
                      <IconButton label={`Take ${s.name} off this run`} onClick={() => setStops((l) => l.filter((_, n) => n !== i))} className="-mr-2"><X {...icon} /></IconButton>
                    </div>
                    <div className={cx("mt-2 grid grid-cols-5 gap-2 transition-opacity", !s.delivered && "opacity-60 focus-within:opacity-100")}>
                      {products.map((p) => (
                        <div key={p.id} className="min-w-0"><p aria-hidden className="mb-1 truncate text-center text-xs text-ink-3">{p.short}</p><QtyInput stepper={false} label={`${p.name} for ${s.name}`} value={s.items[p.id] ?? 0} onChange={(n) => edit(i, (x) => ({ ...x, delivered: n > 0 ? true : x.delivered, items: { ...x.items, [p.id]: n } }))} /></div>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p className="px-5 pb-2 text-ink-3 md:px-6">Pick a route to load its stores, or add them one at a time</p>}
            <div className="flex items-end gap-2 p-5 md:px-6">
              <div className="min-w-0 flex-1"><Field label={ready ? "Add a store that is not on the route" : "Add a store"} error={errors.extra}>{(p) => <PartyInput {...p} value={extra.name} placeholder="Choose or type a store" options={byName(markets).map((m) => ({ id: m.id, name: m.name, note: m.location }))} onChange={(name, id) => { setExtra({ name, id }); setErrors((e) => ({ ...e, extra: undefined })); }} />}</Field></div>
              <Button onClick={addStop} className={cx("md:h-11", errors.extra && "mb-[26px]")}><Plus {...icon} />Add</Button>
            </div>
          </Card>
        </div>
        <section aria-label="Run total" className="relative overflow-hidden rounded-[20px] bg-rust p-5 text-[#fdf3ec] md:p-6 lg:sticky lg:top-8">
          <Arcs className="absolute -right-20 -top-px w-64 rotate-180 text-[#a63f1f]" />
          <div className="relative">
            <p className="text-[13px] text-[#f3d5c6]">Units delivered</p>
            <p className="fig mt-1 text-[48px] leading-[56px] tracking-[-0.04em]"><Rolling text={t.totalUnits.toLocaleString("en-NG")} /></p>
            <p className="mb-3 mt-4">{ready ? `${t.storesDelivered} of ${count(t.storesPlanned, "store")}` : "No stores yet"}</p>
            <StoreMarks light done={t.storesDelivered} planned={t.storesPlanned} />
            <Units light products={products} units={t.unitsByProduct} className="mt-5 border-t border-white/15 pt-4" />
            {problem && <Problem className="mt-6 bg-[#fbeae8] text-[#b3261e]">{problem}</Problem>}
            <button type="button" disabled={busy} onClick={save} className="press mt-6 h-12 w-full rounded-xl bg-[#fdf3ec] font-medium text-[#74290f] hover:bg-white disabled:opacity-60">{busy ? "Saving" : "Save run"}</button>
          </div>
        </section>
      </div>
    </div>
  );
}
