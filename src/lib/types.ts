export type Channel = "walk-in" | "direct" | "market";
export type PaymentStatus = "paid" | "pending";
/** What the office sees: handed over and paid, handed over and owed, or not handed over yet. */
export type OrderStatus = "paid" | "credit" | "pre";
export const STATUSES: { id: OrderStatus; label: string; note: string }[] = [
  { id: "paid", label: "Paid", note: "Delivered, and the money is in" },
  { id: "credit", label: "On credit", note: "Delivered, and they still owe you" },
  { id: "pre", label: "Pre-order", note: "Not delivered yet. It becomes a sale when you deliver it" },
];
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
  /** Written down but not delivered yet. Not a sale, and not owed. It can still be paid early. */
  pre?: boolean;
  /** For bringing it to them. Part of the total. */
  fee: number;
  delivery?: OrderDelivery;
  /** What the customer has been told on WhatsApp. */
  stage?: Stage;
}
export type PayBy = "cash" | "bank" | "link";
export type Stage = "confirmed" | "sent" | "done";
export interface OrderDelivery {
  how: "delivery" | "pickup";
  area?: string;
  address?: string;
  /** Where they dropped a pin. */
  map?: { lat: number; lng: number };
  phone?: string;
  pay?: PayBy;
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
  /** The same for every chat with this person. */
  sender: string;
  phone: string;
  name: string;
  /** Oldest first. The text is empty for things like voice notes. */
  messages: ChatMessage[];
  /** What the AI made of them. Missing until it has read the latest one. */
  reading?: { party: string; channel: Channel; items: { productId: string; qty: number }[]; missed: string[]; simple?: boolean };
  /** Chatting means the customer is still choosing, and answers go out by themselves. */
  status: "chatting" | "waiting" | "ordered" | "dismissed";
  cart?: Cart;
  /** Someone in the office is answering this one. */
  human: boolean;
}
export interface ChatMessage {
  id: string;
  kind: string;
  text: string;
  at: string;
  /** The button or row they tapped. */
  pick?: string;
  /** A photo or file that WhatsApp keeps for 7 days. */
  media?: string;
  place?: { lat: number; lng: number };
  /** We sent it. */
  out?: boolean;
  /** Dealt with by the replies. */
  seen?: boolean;
  /** WhatsApp's reason for not delivering it. */
  failed?: string;
}
export interface Area { id: string; name: string; places: string; fee: number }
/** What a customer has chosen so far. */
export interface Cart {
  items: { productId: string; qty: number }[];
  /** Waiting for a number of this product. */
  asking?: string;
  /** Products to ask about after that one. */
  later?: string[];
  checkout?: boolean;
  how?: "delivery" | "pickup";
  area?: Area;
  address?: string;
  place?: { lat: number; lng: number };
  /** They sent a pin, so the building and door are still needed. */
  door?: boolean;
  pay?: PayBy;
  /** The total and prices they were last shown. */
  quote?: { total: number; prices: Record<string, number> };
  placed?: boolean;
  /** Times placed, so each one is announced. */
  round?: number;
  misses?: number;
  /** Why a person is needed. */
  need?: "person" | "receipt" | "market" | "area";
  /** The order a receipt is for. */
  order?: string;
}
export interface Shop { repliesOn: boolean; areas: Area[]; bank: string }

export interface DB {
  staffSeeFinancials: boolean;
  shop: Shop;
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
