"use client";

import { useState } from "react";
import { count } from "@/lib/calc";
import { useMoney } from "@/lib/currency";
import { formatLong, formatShort, formatWeekday } from "@/lib/dates";
import { compact } from "@/lib/money";
import type { Channel } from "@/lib/types";
import { CHANNELS } from "@/lib/types";
import { Dot, cx } from "./ui";

/** Order totals per day. Past days are hatched, the last day is solid. */
export function SalesBars({ days }: { days: { date: string; total: number; orders: number }[] }) {
  const { id, to, amount } = useMoney();
  const [at, setAt] = useState<number | null>(null);
  // The scale is worked out in the currency on show, so its steps stay round numbers.
  const peak = Math.max(to(1000), ...days.map((d) => to(d.total)));
  const pow = 10 ** Math.floor(Math.log10(peak));
  const step = [0.5, 1, 2, 2.5, 5].map((m) => m * pow).find((s) => peak / s <= 4) ?? pow * 5;
  const top = Math.ceil(peak / step) * step;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const last = days.length - 1;
  const d = days[at ?? last];
  return (
    <figure className="px-5 pb-5 md:px-6">
      <figcaption className="mb-4 flex flex-wrap items-baseline gap-x-3" aria-live="polite">
        <span className="fig text-[32px] leading-10 tracking-[-0.03em] md:text-[40px] md:leading-[48px]">{amount(d.total)}</span>
        <span className="text-ink-3">{at === null || at === last ? "today" : formatLong(d.date)}, {count(d.orders, "order")}</span>
      </figcaption>
      <div className="grid grid-cols-[1fr_44px]" onMouseLeave={() => setAt(null)}>
        <div className="relative h-52 md:h-60">
          {ticks.map((t) => <span key={t} aria-hidden className="absolute inset-x-0 border-t border-line" style={{ bottom: `${(t / top) * 100}%` }} />)}
          <div className="absolute inset-0 flex">
            {days.map((x, i) => (
              <button key={x.date} type="button" aria-label={`${formatLong(x.date)}: ${amount(x.total)}, ${count(x.orders, "order")}`} onMouseEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)} onClick={() => setAt(i)} className="group flex h-full flex-1 items-end justify-center px-[3px] outline-offset-0 md:px-1.5">
                <span className={cx("w-full max-w-10 rounded-t-md transition-opacity duration-150", i === last ? "bg-[var(--ch-market)]" : "hatch", at !== null && at !== i && "opacity-45")} style={{ height: `${Math.max(x.total ? 1.5 : 0, (to(x.total) / top) * 100)}%` }} />
              </button>
            ))}
          </div>
        </div>
        <div aria-hidden className="relative">{ticks.map((t) => <span key={t} className="fig absolute right-0 translate-y-1/2 text-xs text-ink-3" style={{ bottom: `${(t / top) * 100}%` }}>{compact(t, id)}</span>)}</div>
        <div aria-hidden className="mt-2 flex">
          {days.map((x, i) => (
            <span key={x.date} className={cx("flex-1 whitespace-nowrap text-center text-xs", i === (at ?? last) ? "text-ink" : "text-ink-3")}>
              <span className="hidden md:inline">{formatWeekday(x.date)}</span>
              <span className="fig md:hidden">{i % 3 === last % 3 ? formatShort(x.date).split(" ")[0] : ""}</span>
            </span>
          ))}
        </div>
      </div>
    </figure>
  );
}

const ROWS = [100, 86, 72, 58, 44];
const DOTS = (() => {
  const per = ROWS.map((r) => Math.round((Math.PI * r) / 12.4) + 1);
  return ROWS.flatMap((r, k) => Array.from({ length: per[k] }, (_, i) => { const a = Math.PI - (Math.PI * i) / (per[k] - 1); return { f: i / (per[k] - 1), x: +(110 + r * Math.cos(a)).toFixed(2), y: +(108 - r * Math.sin(a)).toFixed(2) }; }));
})();
/** The box's arcs, drawn in dots. Each colour takes its share of the sweep. */
export function ChannelArc({ data }: { data: Record<Channel, number> }) {
  const { amount, short } = useMoney();
  const order: Channel[] = ["market", "walk-in", "direct"];
  const total = order.reduce((n, c) => n + data[c], 0);
  let run = 0;
  const cuts = order.map((c) => (run += total ? data[c] / total : 0));
  return (
    <div className="px-5 pb-5 md:px-6">
      <div className="relative mx-auto max-w-[300px]">
        <svg viewBox="0 0 220 114" className="w-full" aria-hidden>
          {DOTS.map((d, i) => { const k = cuts.findIndex((c) => d.f <= c + 1e-9); return <circle key={i} cx={d.x} cy={d.y} r="3.9" fill={total ? `var(--ch-${order[k < 0 ? 2 : k]})` : "var(--line-strong)"} />; })}
        </svg>
        <p className="absolute inset-x-0 bottom-0 text-center"><span className="fig text-xl tracking-[-0.02em]">{short(total)}</span></p>
      </div>
      <ul className="mt-5 divide-y divide-line">
        {order.map((c) => (
          <li key={c} className="flex items-center gap-2.5 py-2.5"><Dot color={`var(--ch-${c})`} /><span className="flex-1">{CHANNELS.find((x) => x.id === c)!.label}</span><span className="fig text-ink-3">{total ? Math.round((data[c] / total) * 100) : 0}%</span><span className="fig w-24 text-right">{amount(data[c])}</span></li>
        ))}
      </ul>
    </div>
  );
}

/** One mark per store: solid when served, hatched outline when skipped. */
export function StoreMarks({ done, planned, light }: { done: number; planned: number; light?: boolean }) {
  return (
    <div role="img" aria-label={`${done} of ${planned} stores served`} className="flex flex-wrap gap-1">
      {Array.from({ length: planned }, (_, i) => <span key={i} className={cx("h-6 w-2.5 rounded-[4px] transition-colors", light ? (i < done ? "bg-[#f7e9de]" : "bg-[#f7e9de]/20") : i < done ? "bg-[var(--ch-market)]" : "bg-line-strong")} />)}
    </div>
  );
}
/** Ranked list with thin bars. The leader carries the colour. */
export function RankBars({ rows, unit }: { rows: { id: string; label: string; value: number }[]; unit?: (n: number) => string }) {
  const top = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="grid gap-3.5">
      {rows.map((r, i) => (
        <li key={r.id}>
          <div className="mb-1.5 flex justify-between"><span className={i ? "text-ink-2" : "font-medium"}>{r.label}</span><span className="fig">{unit ? unit(r.value) : r.value.toLocaleString("en-NG")}</span></div>
          <div className="h-1.5 rounded-full bg-sunken"><div className={cx("h-full rounded-full", i ? "bg-ink-3/55" : "bg-[var(--ch-market)]")} style={{ width: `${(r.value / top) * 100}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}
