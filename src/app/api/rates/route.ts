import { type Rates, isRates } from "@/lib/money";

/* Free exchange rates, no key needed. The proxy only lets signed-in people reach this. */

const get = async (url: string) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(6000), next: { revalidate: 3600 } });
  if (!res.ok) throw new Error(`Status ${res.status}`);
  return res.json();
};
/** Rates published by central banks. */
async function banks(): Promise<Rates> {
  const list: { date: string; quote: string; rate: number }[] = await get("https://api.frankfurter.dev/v2/rates?base=TRY&quotes=USD,GBP,NGN");
  const of = (q: string) => list.find((r) => r.quote === q)?.rate ?? NaN;
  return { date: list.map((r) => r.date).sort()[0], USD: of("USD"), GBP: of("GBP"), NGN: of("NGN") };
}
/** A second source, for when the first is down. */
async function spare(): Promise<Rates> {
  const { date, try: r } = await get("https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/try.min.json");
  return { date, USD: r.usd, GBP: r.gbp, NGN: r.ngn };
}

export async function GET() {
  for (const source of [banks, spare]) {
    try {
      const rates = await source();
      if (isRates(rates)) return Response.json(rates, { headers: { "Cache-Control": "private, no-store" } });
    } catch (e) {
      console.error(`rates, ${source.name}:`, e instanceof Error ? e.message : "unknown error");
    }
  }
  return Response.json({ error: "Could not get exchange rates" }, { status: 502 });
}
