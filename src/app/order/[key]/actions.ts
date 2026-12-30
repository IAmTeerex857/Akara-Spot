"use server";

import type { PageOrder } from "@/lib/chat";
import { placeFromPage } from "@/lib/chat-worker";

export type Placed = { ok: true } | { ok: false; why: "closed" | "incomplete" | "price" | "busy" | "error" };
const point = (p: unknown) => { const v = p as { lat?: unknown; lng?: unknown } | undefined; return typeof v?.lat === "number" && typeof v.lng === "number" && Math.abs(v.lat) <= 90 && Math.abs(v.lng) <= 180 ? { lat: v.lat, lng: v.lng } : undefined; };

/** Open to anyone holding the link, so nothing it says is trusted: prices, products and ways to pay are all checked again. */
export async function placeOrder(key: string, o: PageOrder): Promise<Placed> {
  if (typeof key !== "string" || !Array.isArray(o?.items) || o.items.length > 20) return { ok: false, why: "incomplete" };
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.replaceAll("\u0000", "").trim().slice(0, max) : undefined);
  try {
    const r = await placeFromPage(key, { items: o.items.map((i) => ({ productId: String(i?.productId), qty: Number(i?.qty) })), how: o.how, area: text(o.area, 40), address: text(o.address, 400), place: point(o.place), pay: o.pay, total: Number(o.total) });
    return r === "placed" ? { ok: true } : { ok: false, why: r };
  } catch (e) {
    console.error("order page:", e instanceof Error ? e.message : "unknown error");
    return { ok: false, why: "error" };
  }
}
