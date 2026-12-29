import type { DB, Delivery, DeliveryStop, Expense, ExpenseCategory, Order, Product } from "../../src/lib/types.ts";
import { addDays, today } from "../../src/lib/dates.ts";
import { orderTotal, summarizeStops } from "../../src/lib/calc.ts";

/** Placeholder prices. Wholesale is 80% of retail until the owner confirms real ones. */
const retail: [string, string, string, number][] = [
  ["agege", "Agege Bread", "Bread", 1200],
  ["egg", "Egg Roll", "Egg roll", 500],
  ["meat", "Meat Pie", "Meat pie", 800],
  ["sausage", "Sausage Roll", "Sausage", 400],
  ["fish", "Fish Roll", "Fish roll", 400],
];
export const PRODUCTS: Product[] = retail.map(([id, name, short, r]) => ({ id, name, short, retailPrice: r, wholesalePrice: Math.round(r * 0.8) }));

/** Made-up records for the tests. */
export function seed(now: string = today()): DB {
  let s = 20261229;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const pick = <T,>(l: T[]) => l[int(0, l.length - 1)];
  let n = 0;
  const id = (p: string) => `${p}-${(++n).toString(36)}`;
  const at = (date: string, h = int(7, 18)) => new Date(`${date}T${String(h).padStart(2, "0")}:${String(int(0, 59)).padStart(2, "0")}:00+01:00`).getTime();
  const phone = () => `0800 000 ${String(int(100, 9999)).padStart(4, "0")}`;
  const start = addDays(now, -34);

  const customers = ["Amaka Eze", "Bola Akinwale", "Chidi Nwosu", "Damilola Ojo", "Efe Okoro", "Funke Bello", "Grace Udo", "Halima Sani", "Ify Okafor", "Kunle Alabi", "Ngozi Ibe", "Segun Lawal"].map((name, i) => ({
    id: id("c"), createdAt: at(start), name, phone: phone(), notes: ["Prefers delivery", "", "Office order every Friday", "", "Calls before pickup", ""][i % 6],
  }));
  const markets = (
    [
      ["Mile 12 Market, Stall 14", "Mama Risi", "Ketu", "Weekly credit"],
      ["Oyingbo Market, Stall 3", "Alhaja Kudi", "Ebute Metta", "Weekly credit"],
      ["Iya Bose Stores", "Bose Adeleke", "Yaba", "Cash on delivery"],
      ["Mushin Provisions", "Uche Nnaji", "Mushin", "Consignment"],
      ["Balogun Market, Line B", "Rukayat Salami", "Lagos Island", "Weekly credit"],
      ["Surulere Mini Mart", "Peter Etim", "Surulere", "Cash on delivery"],
      ["Ikeja Underbridge, Shop 6", "Joy Osagie", "Ikeja", "Weekly credit"],
      ["Ketu Fruit Market, Stall 22", "Baba Sule", "Ketu", "Consignment"],
      ["Ojota Junction Kiosk", "Tope Ajayi", "Ojota", "Cash on delivery"],
      ["Tejuosho Plaza, Shop 41", "Linda Obi", "Yaba", "Weekly credit"],
    ] as const
  ).map(([name, contact, location, terms]) => ({ id: id("m"), createdAt: at(start), name, contact, location, terms, phone: phone() }));
  const drivers = ["Tunde Balogun", "Emeka Obi", "Sola Adeyemi", "Musa Ibrahim"].map((name) => ({ id: id("d"), createdAt: at(start), name, phone: phone() }));
  const stop = (i: number) => ({ name: markets[i].name, marketId: markets[i].id });
  const routes = [
    { name: "Ketu and Mile 12", area: "Lagos Mainland", driverId: drivers[0].id, stops: [stop(0), stop(7), stop(8)] },
    { name: "Yaba loop", area: "Yaba", driverId: drivers[1].id, stops: [stop(2), stop(9), stop(1), { name: "Sabo Bus Stop Kiosk" }] },
    { name: "Mushin and Surulere", area: "Surulere", driverId: drivers[2].id, stops: [stop(3), stop(5), { name: "Ojuelegba Corner Shop" }] },
    { name: "Ikeja run", area: "Ikeja", driverId: drivers[3].id, stops: [stop(6), { name: "Allen Avenue Kiosk" }] },
    { name: "Island drop", area: "Lagos Island", driverId: undefined, stops: [stop(4)] },
  ].map((r) => ({ id: id("r"), createdAt: at(start), ...r }));

  const orders: Order[] = [];
  const expenses: Expense[] = [];
  const deliveries: Delivery[] = [];
  const spend = (date: string, desc: string, category: ExpenseCategory, amount: number) => expenses.push({ id: id("x"), createdAt: at(date), desc, category, amount, date });

  for (let back = 34; back >= 0; back--) {
    const date = addDays(now, -back);
    const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
    const busy = dow === 6 ? 1.45 : dow === 5 ? 1.25 : dow === 0 ? 0.6 : 1;
    const line = (k: number, wholesale: boolean, lo: number, hi: number) => {
      const p = PRODUCTS[k];
      return { productId: p.id, name: p.name, qty: Math.max(1, Math.round(int(lo, hi) * (wholesale ? busy : 1))), unitPrice: wholesale ? p.wholesalePrice : p.retailPrice };
    };
    const push = (o: Omit<Order, "id" | "createdAt" | "total" | "payment" | "payments" | "date" | "fee">, paid: "paid" | "pending" | "part") => {
      const total = orderTotal(o.items);
      const amount = paid === "paid" ? total : paid === "part" ? Math.round((total * 0.4) / 500) * 500 : 0;
      orders.push({ ...o, fee: 0, id: id("o"), createdAt: at(date), date, total, payment: paid === "paid" ? "paid" : "pending", payments: amount ? [{ id: id("p"), amount, date }] : [] });
    };
    const some = (max: number) => [0, 1, 2, 3, 4].filter(() => rnd() < 0.5).slice(0, max);

    for (let i = 0; i < Math.round(int(2, 3) * busy); i++) {
      const c = rnd() < 0.25 ? pick(customers) : undefined;
      push({ channel: "walk-in", party: c?.name ?? "Walk-in", partyId: c?.id, items: (some(3).length ? some(3) : [0]).concat().slice(0, 3).map((k) => line(k, false, 1, 6)) }, "paid");
    }
    for (let i = 0; i < int(1, 2); i++) {
      const c = pick(customers);
      const ks = some(4);
      push({ channel: "direct", party: c.name, partyId: c.id, items: (ks.length ? ks : [0, 2]).map((k) => line(k, false, 2, 10)) }, back < 3 && rnd() < 0.3 ? "pending" : "paid");
    }
    if (dow !== 0)
      for (let i = 0; i < int(1, 2); i++) {
        const m = pick(markets);
        const ks = some(5);
        const owes = back < 4 ? rnd() < 0.7 : back < 12 ? rnd() < 0.35 : rnd() < 0.06;
        push({ channel: "market", party: m.name, partyId: m.id, items: [0, ...ks.filter((k) => k)].map((k) => line(k, true, 10, 30)) }, owes ? (rnd() < 0.35 ? "part" : "pending") : "paid");
      }
    for (const o of orders) if (!o.items.length) { o.items = [line(0, false, 1, 3)]; o.total = orderTotal(o.items); o.payments = [{ id: id("p"), amount: o.total, date }]; }

    if (dow !== 0 || back === 0)
      for (const r of routes.slice(0, back === 0 ? 3 : 4)) {
        if (back !== 0 && rnd() < 0.25) continue;
        const d = drivers.find((x) => x.id === r.driverId)!;
        const stops: DeliveryStop[] = r.stops.map((st, i) => {
          const delivered = i === 0 || rnd() < 0.86;
          const items: Record<string, number> = {};
          if (delivered) PRODUCTS.forEach((p, k) => { if (k === 0 || rnd() < 0.6) items[p.id] = Math.round(int(6, 24) * busy); });
          return { ...st, delivered, items };
        });
        deliveries.push({ id: id("v"), createdAt: at(date, int(8, 13)), date, driverId: d.id, driverName: d.name, route: r.name, stops, ...summarizeStops(stops) });
      }

    if (dow === 1) spend(date, "Flour, 3 bags", "Ingredients", 3 * int(520, 560) * 100);
    if (dow === 1) spend(date, "Margarine and sugar", "Ingredients", int(380, 460) * 100);
    if (dow === 3) spend(date, "Eggs, 8 crates", "Ingredients", 8 * int(54, 60) * 100);
    if (dow === 3) spend(date, "Mince and sausage", "Ingredients", int(300, 390) * 100);
    if (dow === 5) spend(date, "Weekly wages", "Labor", 95000);
    if (dow === 2) spend(date, "Bread nylon and paper bags", "Packaging", int(140, 210) * 100);
    if (dow === 2 || dow === 5) spend(date, "Van fuel", "Transport", int(150, 220) * 100);
    if (dow === 4) spend(date, "Diesel for the generator", "Utilities", int(240, 310) * 100);
    if (back === 20) spend(date, "Oven door repair", "Other", 28000);
    if (back === 0) spend(date, "Vegetable oil, 25 litres", "Ingredients", 61500);
  }
  return { staffSeeFinancials: false, shop: { repliesOn: false, areas: [], bank: "" }, requests: [], products: PRODUCTS.map((p) => ({ ...p })), orders, customers, markets, expenses, drivers, routes, deliveries };
}
