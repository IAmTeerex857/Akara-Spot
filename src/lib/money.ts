/* Every amount is recorded in Turkish lira. Other currencies are only a way of looking at it. */

export type Currency = "TRY" | "USD" | "GBP" | "NGN";
export const CURRENCIES: { id: Currency; symbol: string; name: string; places: 0 | 2 }[] = [
  { id: "TRY", symbol: "₺", name: "Turkish lira", places: 0 },
  { id: "USD", symbol: "$", name: "US dollars", places: 2 },
  { id: "GBP", symbol: "£", name: "British pounds", places: 2 },
  { id: "NGN", symbol: "₦", name: "Nigerian naira", places: 0 },
];
export const currency = (id: Currency) => CURRENCIES.find((c) => c.id === id)!;
export const isCurrency = (v: unknown): v is Currency => CURRENCIES.some((c) => c.id === v);

/** What one lira buys, and when that price was taken. */
export interface Quote { rate: number; at: string }
/** Any of these may be missing when its source is down. */
export type Rates = Partial<Record<Exclude<Currency, "TRY">, Quote>>;
export function readRates(v: unknown): Rates {
  const out: Rates = {};
  for (const id of ["USD", "GBP", "NGN"] as const) {
    const q = (v as Rates | null)?.[id];
    if (q && Number.isFinite(q.rate) && q.rate > 0 && !Number.isNaN(Date.parse(q.at))) out[id] = { rate: q.rate, at: q.at };
  }
  return out;
}
/** Undefined when there is no price for that currency. */
export const rateOf = (id: Currency, rates: Rates) => (id === "TRY" ? 1 : rates[id]?.rate);

/** Writes an amount that is already in that currency. */
export function format(n: number, id: Currency = "TRY") {
  const { symbol, places } = currency(id);
  const text = Math.abs(n).toLocaleString("en-GB", { minimumFractionDigits: places, maximumFractionDigits: places });
  return `${n < 0 && /[1-9]/.test(text) ? "-" : ""}${symbol}${text}`;
}
/** Short form for chart labels: ₺1.5k, $2m. */
export function compact(n: number, id: Currency = "TRY") {
  const { symbol } = currency(id);
  const a = Math.abs(n);
  const short = (v: number) => String(Number(v.toFixed(1)));
  const text = a >= 999_950 ? `${short(a / 1e6)}m` : a >= 1000 ? `${short(a / 1000)}k` : Number.isInteger(a) ? String(a) : a.toFixed(currency(id).places);
  return `${n < 0 ? "-" : ""}${symbol}${text}`;
}
export const lira = (n: number) => format(n);
