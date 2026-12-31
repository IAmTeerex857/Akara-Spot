import type { Channel, DB, Delivery, DeliveryStop, Order, OrderItem, OrderStatus, Payment, Period } from "./types.ts";
import { inPeriod, today } from "./dates.ts";

export const sum = (n: number[]) => n.reduce((a, b) => a + b, 0);

export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-NG")} ${n === 1 ? one : many}`;

/* Orders */
export const orderTotal = (items: Pick<OrderItem, "qty" | "unitPrice">[]) => sum(items.map((i) => i.qty * i.unitPrice));
export const paidOn = (o: Pick<Order, "payments">) => sum(o.payments.map((p) => p.amount));
/** What is left to pay. A part payment lowers it; a paid order owes nothing. */
export const balanceOf = (o: Pick<Order, "payment" | "total" | "payments">) =>
  o.payment === "paid" ? 0 : Math.max(0, o.total - paidOn(o));
export const statusOf = (o: Pick<Order, "payment" | "pre">): OrderStatus => (o.pre ? "pre" : o.payment === "paid" ? "paid" : "credit");
/** What they owe for things they already have. Nobody owes for a pre-order. */
export const creditOf = (o: Pick<Order, "payment" | "total" | "payments" | "pre">) => (o.pre ? 0 : balanceOf(o));
/** Orders that count as sales. */
export const delivered = <T extends Pick<Order, "pre">>(orders: T[]) => orders.filter((o) => !o.pre);
/** The day money came in. An older order typed in later as paid was paid on its own day, not on the day it was typed. */
export const paidDay = (o: Pick<Order, "date" | "createdAt">, p: Pick<Payment, "date">) => (p.date > o.date && p.date === today(new Date(o.createdAt)) ? o.date : p.date);

/** Everyone with something unpaid, biggest debt first. A saved customer or market is one line however its name was typed. */
export interface Debt { party: string; owed: number; orders: number; days: number }
export function whoOwes(orders: Pick<Order, "partyId" | "party" | "date" | "payment" | "total" | "payments" | "pre">[], now: string): Debt[] {
  const by = new Map<string, Debt>();
  for (const o of orders) {
    const owed = creditOf(o);
    if (!owed) continue;
    const key = o.partyId ?? o.party.trim().toLowerCase();
    const days = Math.round((Date.parse(now) - Date.parse(o.date)) / 864e5);
    const d = by.get(key);
    if (d) { d.owed += owed; d.orders++; d.days = Math.max(d.days, days); }
    else by.set(key, { party: o.party, owed, orders: 1, days });
  }
  return [...by.values()].sort((a, b) => b.owed - a.owed || b.days - a.days);
}

/* Dashboard figures */
/** Money for the days chosen. Sales count on the day they are delivered, money on the day it comes in. What is owed is always everything. */
export function figures(db: Pick<DB, "orders" | "expenses">, on: (date: string) => boolean = () => true) {
  const sales = sum(delivered(db.orders).filter((o) => on(o.date)).map((o) => o.total));
  const received = sum(db.orders.flatMap((o) => o.payments.filter((p) => on(paidDay(o, p))).map((p) => p.amount)));
  const expenses = sum(db.expenses.filter((e) => on(e.date)).map((e) => e.amount));
  return { sales, received, expenses, profit: received - expenses, outstanding: sum(db.orders.map(creditOf)) };
}
export function revenueByChannel(orders: Order[]): Record<Channel, number> {
  const r: Record<Channel, number> = { "walk-in": 0, direct: 0, market: 0 };
  for (const o of orders) r[o.channel] += o.total;
  return r;
}
export function unitsSold(orders: Order[]): { productId: string; name: string; qty: number }[] {
  const m = new Map<string, { productId: string; name: string; qty: number }>();
  for (const o of orders)
    for (const i of o.items) {
      const e = m.get(i.productId) ?? { productId: i.productId, name: i.name, qty: 0 };
      e.qty += i.qty;
      m.set(i.productId, e);
    }
  return [...m.values()].sort((a, b) => b.qty - a.qty);
}

/* Deliveries */
export function summarizeStops(stops: DeliveryStop[]): Pick<Delivery, "storesPlanned" | "storesDelivered" | "totalUnits" | "unitsByProduct"> {
  const done = stops.filter((s) => s.delivered);
  const unitsByProduct: Record<string, number> = {};
  for (const s of done) for (const [p, q] of Object.entries(s.items)) if (q > 0) unitsByProduct[p] = (unitsByProduct[p] ?? 0) + q;
  return { storesPlanned: stops.length, storesDelivered: done.length, totalUnits: sum(Object.values(unitsByProduct)), unitsByProduct };
}
export function mergeUnits(list: Record<string, number>[]): Record<string, number> {
  const r: Record<string, number> = {};
  for (const u of list) for (const [p, q] of Object.entries(u)) r[p] = (r[p] ?? 0) + q;
  return r;
}
export interface DriverRow {
  driverId: string;
  name: string;
  runs: number;
  stores: number;
  units: number;
  byProduct: Record<string, number>;
}
export function performance(deliveries: Delivery[], period: Period, now?: string) {
  const list = deliveries.filter((d) => inPeriod(d.date, period, now));
  const rows = new Map<string, DriverRow>();
  for (const d of list) {
    const r = rows.get(d.driverId) ?? { driverId: d.driverId, name: d.driverName, runs: 0, stores: 0, units: 0, byProduct: {} };
    r.runs += 1;
    r.stores += d.storesDelivered;
    r.units += d.totalUnits;
    r.byProduct = mergeUnits([r.byProduct, d.unitsByProduct]);
    rows.set(d.driverId, r);
  }
  return {
    runs: list.length,
    stores: sum(list.map((d) => d.storesDelivered)),
    planned: sum(list.map((d) => d.storesPlanned)),
    units: sum(list.map((d) => d.totalUnits)),
    byProduct: mergeUnits(list.map((d) => d.unitsByProduct)),
    drivers: [...rows.values()].sort((a, b) => b.units - a.units),
  };
}

export const newestFirst = <T extends { date: string; createdAt: number }>(list: T[]) =>
  [...list].sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1));
export const byName = <T extends { name: string }>(list: T[]) => [...list].sort((a, b) => a.name.localeCompare(b.name));
