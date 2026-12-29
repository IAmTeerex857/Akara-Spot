"use client";

import { useState } from "react";
import { ChevronDown, Pencil, Plus } from "lucide-react";
import { useActions } from "@/components/actions";
import { Avatar, Button, Card, CardHead, DeleteButton, EmptyState, IconButton, PageHeader, Select, cx, icon } from "@/components/ui";
import { byName, count } from "@/lib/calc";
import { useMe } from "@/lib/me";
import { save, useData } from "@/lib/store";
import type { Driver, Route } from "@/lib/types";

export function Drivers() {
  const { drivers, routes } = useData();
  const { open, askDelete } = useActions();
  if (useMe().role === "driver")
    return (
      <>
        <PageHeader title="My routes" note={count(routes.length, "route")} />
        <Card><ul className="divide-y divide-line">{byName(routes).map((r) => <RouteRow key={r.id} r={r} drivers={drivers} />)}</ul>{!routes.length && <EmptyState title="No routes yet" note="The office assigns your routes. They show up here" />}</Card>
      </>
    );
  return (
    <>
      <PageHeader title="Drivers & Routes" note={`${count(drivers.length, "driver")}, ${count(routes.length, "route")}`}>
        <Button onClick={() => open({ t: "driver" })}><Plus {...icon} />Add driver</Button>
        <Button variant="primary" onClick={() => open({ t: "route" })}><Plus {...icon} />Add route</Button>
      </PageHeader>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
        <Card>
          <CardHead title="Routes" note="Change a driver here at any time" />
          <ul className="divide-y divide-line border-t border-line">{byName(routes).map((r) => <RouteRow key={r.id} r={r} drivers={drivers} />)}</ul>
          {!routes.length && <EmptyState title="No routes yet" note="A route is a driver's list of stores" />}
        </Card>
        <Card>
          <CardHead title="Drivers" />
          <ul className="divide-y divide-line border-t border-line">
            {byName(drivers).map((d) => {
              const mine = routes.filter((r) => r.driverId === d.id);
              return (
                <li key={d.id} className="flex items-center gap-3 py-3 pl-5 pr-2 md:pl-6 md:pr-4">
                  <Avatar name={d.name} />
                  <div className="min-w-0 flex-1"><p className="truncate font-medium">{d.name}</p><p className="truncate text-[13px] text-ink-3">{mine.length ? mine.map((r) => r.name).join(", ") : "No routes assigned"}</p></div>
                  <span className="flex"><IconButton label={`Edit ${d.name}`} onClick={() => open({ t: "driver", rec: d })}><Pencil {...icon} /></IconButton>
                  <DeleteButton label={`Delete ${d.name}`} onClick={() => askDelete({ collection: "drivers", id: d.id, title: `Delete ${d.name}?`, note: `${mine.length ? `${count(mine.length, "route")} will be left without a driver. ` : ""}Past runs keep this name.`, done: "Driver deleted" })} /></span>
                </li>
              );
            })}
          </ul>
          {!drivers.length && <EmptyState title="No drivers yet" />}
        </Card>
      </div>
    </>
  );
}

function RouteRow({ r, drivers }: { r: Route; drivers: Driver[] }) {
  const [on, setOn] = useState(false);
  const { open, askDelete, toast } = useActions();
  const [busy, setBusy] = useState(false);
  const office = useMe().role !== "driver";
  const reassign = async (id: string) => {
    setBusy(true);
    try {
      await save("routes", { ...r, driverId: id || undefined }, false);
      toast(id ? `${r.name} is now ${drivers.find((d) => d.id === id)?.name}'s` : `${r.name} has no driver`);
    } catch (e) {
      toast((e as Error).message);
    }
    setBusy(false);
  };
  const known = drivers.some((d) => d.id === r.driverId);
  return (
    <li className="py-3 pl-5 pr-2 md:pl-6 md:pr-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 md:grid-cols-[minmax(0,1fr)_190px_auto]">
        <button type="button" aria-expanded={on} onClick={() => setOn(!on)} className="flex min-h-11 min-w-0 items-center gap-3 rounded-lg text-left">
          <ChevronDown {...icon} className={cx("shrink-0 text-ink-3 transition-transform duration-200", !on && "-rotate-90")} />
          <span className="min-w-0"><span className="block truncate font-medium">{r.name}</span><span className="block truncate text-[13px] text-ink-3">{[count(r.stops.length, "store"), r.area].filter(Boolean).join(", ")}</span></span>
        </button>
        {office && <><div className="max-md:order-3 max-md:col-span-2 max-md:pr-2"><Select aria-label={`Driver for ${r.name}`} value={known ? r.driverId : ""} disabled={busy} onChange={(e) => reassign(e.target.value)} className="md:h-10">
          <option value="">Unassigned</option>{byName(drivers).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </Select></div>
        <span className="flex"><IconButton label={`Edit ${r.name}`} onClick={() => open({ t: "route", rec: r })}><Pencil {...icon} /></IconButton>
        <DeleteButton label={`Delete ${r.name}`} onClick={() => askDelete({ collection: "routes", id: r.id, title: `Delete ${r.name}?`, note: "Its stores stay in Markets, and past runs keep the route's name.", done: "Route deleted" })} /></span></>}
      </div>
      {on && <ol className="page-in ml-[7px] mt-1 border-l border-line-strong pb-1">{r.stops.map((s, i) => <li key={i} className="relative flex min-h-9 items-center pl-5 text-ink-2 before:absolute before:left-0 before:h-px before:w-3 before:bg-line-strong">{s.name}</li>)}</ol>}
    </li>
  );
}
