import type { Collection, Customer, DB, Delivery, Driver, Expense, Market, Order, Product, Route, Shop, WhatsAppRequest } from "./types.ts";

/* Database rows to app records. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;
const base = (r: Row) => ({ id: r.id as string, createdAt: Date.parse(r.created_at), updatedAt: Date.parse(r.updated_at) });

export const toShop = (r: Row): Shop => ({ repliesOn: Boolean(r.replies_on), areas: Array.isArray(r.areas) ? r.areas : [], bank: r.bank ?? "" });
export const toProduct = (r: Row): Product => ({ id: r.id, name: r.name, short: r.short, retailPrice: r.retail_price, wholesalePrice: r.wholesale_price });
const read = {
  orders: (r: Row): Order => ({ ...base(r), channel: r.channel, partyId: r.party_id ?? undefined, party: r.party, date: r.date, items: r.items, total: r.total, payment: r.payment, payments: r.payments, pre: Boolean(r.pre_order), fee: r.fee ?? 0, delivery: r.delivery ?? undefined, stage: r.stage ?? undefined }),
  customers: (r: Row): Customer => ({ ...base(r), name: r.name, phone: r.phone, notes: r.notes }),
  markets: (r: Row): Market => ({ ...base(r), name: r.name, contact: r.contact, phone: r.phone, location: r.location, terms: r.terms }),
  expenses: (r: Row): Expense => ({ ...base(r), desc: r.description, category: r.category, amount: r.amount, date: r.date }),
  drivers: (r: Row): Driver => ({ ...base(r), name: r.name, phone: r.phone }),
  routes: (r: Row): Route => ({ ...base(r), name: r.name, area: r.area, driverId: r.driver_id ?? undefined, stops: r.stops }),
  deliveries: (r: Row): Delivery => ({ ...base(r), date: r.date, driverId: r.driver_id, driverName: r.driver_name, route: r.route, stops: r.stops, storesPlanned: r.stores_planned, storesDelivered: r.stores_delivered, totalUnits: r.total_units, unitsByProduct: r.units_by_product }),
  requests: (r: Row): WhatsAppRequest => ({ ...base(r), sender: r.sender, phone: r.phone, name: r.name, messages: r.messages, reading: r.reading ?? undefined, status: r.status, cart: r.cart ?? undefined, human: Boolean(r.human) }),
};
export const fromRow = <C extends Collection | "requests">(c: C, r: Row) => read[c](r) as DB[C][number];

/** The fields a form may write. Totals, authors and dates of entry are filled in by the database. */
export const toRow = {
  customers: (v: Customer): Row => ({ name: v.name, phone: v.phone, notes: v.notes }),
  markets: (v: Market): Row => ({ name: v.name, contact: v.contact, phone: v.phone, location: v.location, terms: v.terms }),
  expenses: (v: Expense): Row => ({ description: v.desc, category: v.category, amount: v.amount, date: v.date }),
  drivers: (v: Driver): Row => ({ name: v.name, phone: v.phone }),
  routes: (v: Route): Row => ({ name: v.name, area: v.area, driver_id: v.driverId ?? null, stops: v.stops }),
};
export const runRow = (v: Pick<Delivery, "id" | "date" | "driverId" | "driverName" | "route" | "stops">): Row => ({
  id: v.id, date: v.date, driver_id: v.driverId, route: v.route, stops: v.stops,
  // Required columns. The database works out the real values from the stores.
  driver_name: v.driverName, stores_planned: 0, stores_delivered: 0, total_units: 0, units_by_product: {},
});
