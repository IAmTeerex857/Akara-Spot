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

/** What one lira buys, and the day that was published. */
export interface Rates { date: string; USD: number; GBP: number; NGN: number }
export function isRates(v: unknown): v is Rates {
  const r = v as Rates | null;
  return !!r && typeof r.date === "string" && [r.USD, r.GBP, r.NGN].every((n) => typeof n === "number" && Number.isFinite(n) && n > 0);
}
export const convert = (lira: number, to: Currency, rates?: Rates) => (to === "TRY" ? lira : lira * rates![to]);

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
