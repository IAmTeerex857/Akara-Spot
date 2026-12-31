import { type DB, STATUSES } from "./types.ts";
import { balanceOf, newestFirst, paidOn, statusOf } from "./calc.ts";

type Cell = string | number;
/** Quotes when needed, and stops a name such as "=1+1" from running as a spreadsheet formula. */
export function cell(v: Cell): string {
  if (typeof v === "number") return String(v);
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export const toCSV = (rows: Cell[][]) => rows.map((r) => r.map(cell).join(",")).join("\r\n");

export function ordersCSV(db: DB, orders = db.orders) {
  return toCSV([
    ["Date", "Channel", "Customer or market", ...db.products.map((p) => p.name), "Delivery (TL)", "Total (TL)", "Paid (TL)", "Balance (TL)", "Status"],
    ...newestFirst(orders).map((o) => [
      o.date, o.channel, o.party,
      ...db.products.map((p) => o.items.filter((i) => i.productId === p.id).reduce((n, i) => n + i.qty, 0)),
      o.fee ?? 0, o.total, paidOn(o), balanceOf(o), STATUSES.find((s) => s.id === statusOf(o))!.label,
    ]),
  ]);
}
export function expensesCSV(db: DB) {
  return toCSV([["Date", "Description", "Category", "Amount (TL)"], ...newestFirst(db.expenses).map((e) => [e.date, e.desc, e.category, e.amount])]);
}
export function deliveriesCSV(db: DB) {
  return toCSV([
    ["Date", "Driver", "Route", "Store", "Delivered", ...db.products.map((p) => p.name)],
    ...newestFirst(db.deliveries).flatMap((d) =>
      d.stops.map((s) => [d.date, d.driverName, d.route, s.name, s.delivered ? "yes" : "no", ...db.products.map((p) => (s.delivered ? s.items[p.id] ?? 0 : 0))]),
    ),
  ]);
}
export function download(name: string, text: string, type = "text/csv") {
  const url = URL.createObjectURL(new Blob(type === "text/csv" ? ["\ufeff", text] : [text], { type: `${type};charset=utf-8` }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
