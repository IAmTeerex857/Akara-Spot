import { type Rates, readRates } from "@/lib/money";
import { liraPrices, streetNaira } from "@/lib/rates";

/** The proxy only lets signed-in people reach this. */
export async function GET() {
  const [l, s] = await Promise.allSettled([liraPrices(), streetNaira()]);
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
