import { type Rates, readRates } from "@/lib/money";

/* What money really changes hands for, not central bank rates. Both sources are free and need no key. The proxy only lets signed-in people reach this. */

const get = async (url: string, seconds: number) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(8000), next: { revalidate: seconds } });
  if (!res.ok) throw new Error(`Status ${res.status}`);
  return res.json();
};
/** Open market prices in lira, updated through the day. Halfway between buying and selling. Times are Turkish. */
async function lira() {
  const { meta, data } = await get("https://finans.truncgil.com/api/v1/rates", 300);
  const mid = (id: string) => (data[id].buying + data[id].selling) / 2;
  return { usd: mid("USD"), gbp: mid("GBP"), at: new Date(`${meta.updated_at.replace(" ", "T")}+03:00`).toISOString() };
}
/** The parallel market: naira for one dollar on the street. */
async function street() {
  const { parallel, official, updated } = await get("https://tradenaira.com/wp-json/tn/v1/rates", 900);
  // A street price far from the official one is a typing mistake at the source.
  if (!(parallel.USD > official.USD / 2 && parallel.USD < official.USD * 3)) throw new Error("That street rate cannot be right");
  return { usd: parallel.USD as number, at: new Date(updated).toISOString() };
}

export async function GET() {
  const [l, s] = await Promise.allSettled([lira(), street()]);
  for (const r of [l, s]) if (r.status === "rejected") console.error("rates:", r.reason instanceof Error ? r.reason.message : "unknown error");
  const rates: Rates = {};
  if (l.status === "fulfilled") {
    const { usd, gbp, at } = l.value;
    rates.USD = { rate: 1 / usd, at };
    rates.GBP = { rate: 1 / gbp, at };
    // Lira to naira goes through the dollar, and is only as recent as the older of the two prices.
    if (s.status === "fulfilled") rates.NGN = { rate: s.value.usd / usd, at: s.value.at < at ? s.value.at : at };
  }
  const good = readRates(rates);
  return Response.json(good, { status: Object.keys(good).length ? 200 : 502, headers: { "Cache-Control": "private, no-store" } });
}
