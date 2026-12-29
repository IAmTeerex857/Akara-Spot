import { createHmac, timingSafeEqual } from "node:crypto";

/* Bachs takes the money for payment links. */

/** What to ask for. Whole naira, rounded up so an order is never a few kobo short, and the same in dollars for foreign cards. */
export function priceOf(lira: number, usdInLira: number, usdInNaira: number) {
  const usd = lira / usdInLira;
  const naira = Math.ceil(Number((usd * usdInNaira).toFixed(4)));
  // Bachs does not take less than a dollar in dollars.
  return { naira, pricing: { currency: "NGN", amount: `${naira}.00`, ...(usd >= 1 && { currency_options: { USD: (Math.ceil(Number((usd * 100).toFixed(4))) / 100).toFixed(2) } }) } };
}

/** Checks a delivery against the signing secret: "t=...,v1=...", with one v1 for each secret that is still valid. */
export function fromBachs(raw: string, header: string | null, secret: string, now = Date.now()) {
  const parts = (header ?? "").split(",").map((p) => p.trim().split("="));
  const t = parts.find(([k]) => k === "t")?.[1] ?? "";
  if (!/^\d+$/.test(t) || Math.abs(now / 1000 - Number(t)) > 300) return false;
  const mine = Buffer.from(createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex"));
  return parts.some(([k, v]) => { const theirs = Buffer.from(v ?? ""); return k === "v1" && theirs.length === mine.length && timingSafeEqual(theirs, mine); });
}
