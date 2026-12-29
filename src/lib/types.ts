export type Channel = "walk-in" | "direct" | "market";
export type PaymentStatus = "paid" | "pending";
export type Terms = "Cash on delivery" | "Weekly credit" | "Consignment";
export type ExpenseCategory = "Ingredients" | "Packaging" | "Labor" | "Utilities" | "Transport" | "Other";
export type Period = "today" | "week" | "month" | "all";

export const CHANNELS: { id: Channel; label: string }[] = [
  { id: "walk-in", label: "Walk-in" },
  { id: "direct", label: "Direct" },
  { id: "market", label: "Market" },
];
export const TERMS: Terms[] = ["Cash on delivery", "Weekly credit", "Consignment"];
export const EXPENSE_CATEGORIES: ExpenseCategory[] = ["Ingredients", "Packaging", "Labor", "Utilities", "Transport", "Other"];

interface Rec {
  id: string;
  createdAt: number;
  updatedAt?: number;
}

export type Role = "owner" | "staff" | "driver";
export const ROLES: { id: Role; label: string; note: string }[] = [
  { id: "owner", label: "Owner", note: "Everything, including prices, team and deletions" },
  { id: "staff", label: "Office staff", note: "Orders, customers, markets, expenses, drivers and routes" },
  { id: "driver", label: "Driver", note: "Their own routes and runs only" },
];
/** The signed-in person. */
export interface Me {
  id: string;
  name: string;
  email: string;
  role: Role;
  driverId?: string;
}

export interface Product {
  id: string;
  name: string;
  short: string;
  retailPrice: number;
  wholesalePrice: number;
}
export interface OrderItem {
  productId: string;
  name: string;
  qty: number;
  /** Price at the time of sale. Later price changes never touch it. */
  unitPrice: number;
}
export interface Payment {
  id: string;
  amount: number;
  date: string;
  /** Set when the customer paid online, so nobody recorded it by hand. */
  via?: "link";
}
export interface Order extends Rec {
  channel: Channel;
  /** Customer or market id, when the party is a saved one. */
  partyId?: string;
  party: string;
  date: string;
  items: OrderItem[];
  total: number;
  payment: PaymentStatus;
  payments: Payment[];
}
export interface Customer extends Rec {
  name: string;
  phone: string;
  notes: string;
}
export interface Market extends Rec {
  name: string;
  contact: string;
  phone: string;
  location: string;
  terms: Terms;
}
export interface Expense extends Rec {
  desc: string;
  category: ExpenseCategory;
  amount: number;
  date: string;
}
export interface Driver extends Rec {
  name: string;
  phone: string;
}
export interface RouteStop {
  name: string;
  marketId?: string;
}
export interface Route extends Rec {
  name: string;
  area: string;
  driverId?: string;
  stops: RouteStop[];
}
export interface DeliveryStop extends RouteStop {
  delivered: boolean;
  /** Product id to quantity. */
  items: Record<string, number>;
}
export interface Delivery extends Rec {
  date: string;
  driverId: string;
  /** Kept for display, so the log still reads after a driver is deleted. */
  driverName: string;
  route: string;
  stops: DeliveryStop[];
  storesPlanned: number;
  storesDelivered: number;
  totalUnits: number;
  unitsByProduct: Record<string, number>;
}

/** Everything one person has sent on WhatsApp since they were last dealt with. */
export interface WhatsAppRequest extends Rec {
  phone: string;
  name: string;
  /** Oldest first. The text is empty for things like voice notes. */
  messages: { id: string; kind: string; text: string; at: string }[];
  /** What the AI made of them. Missing until it has read the latest one. */
  reading?: { party: string; channel: Channel; items: { productId: string; qty: number }[]; missed: string[]; simple?: boolean };
  status: "waiting" | "ordered" | "dismissed";
}

export interface DB {
  staffSeeFinancials: boolean;
  products: Product[];
  orders: Order[];
  customers: Customer[];
  markets: Market[];
  expenses: Expense[];
  drivers: Driver[];
  routes: Route[];
  deliveries: Delivery[];
  requests: WhatsAppRequest[];
}
export type Collection = "orders" | "customers" | "markets" | "expenses" | "drivers" | "routes" | "deliveries";
