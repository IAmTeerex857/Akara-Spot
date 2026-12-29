import "server-only";

/* What money really changes hands for, not central bank rates. Both sources are free and need no key. */

const get = async (url: string, seconds: number) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(8000), next: { revalidate: seconds } });
  if (!res.ok) throw new Error(`Status ${res.status}`);
  return res.json();
};
/** Open market prices in lira, updated through the day. Halfway between buying and selling. Times are Turkish. */
export async function liraPrices() {
  const { meta, data } = await get("https://finans.truncgil.com/api/v1/rates", 300);
  const mid = (id: string) => (data[id].buying + data[id].selling) / 2;
  return { usd: mid("USD"), gbp: mid("GBP"), at: new Date(`${meta.updated_at.replace(" ", "T")}+03:00`).toISOString() };
}
/** The parallel market: naira for one dollar on the street. */
export async function streetNaira() {
  const { parallel, official, updated } = await get("https://tradenaira.com/wp-json/tn/v1/rates", 900);
  // A street price far from the official one is a typing mistake at the source.
  if (!(parallel.USD > official.USD / 2 && parallel.USD < official.USD * 3)) throw new Error("That street rate cannot be right");
  return { usd: parallel.USD as number, at: new Date(updated).toISOString() };
}
