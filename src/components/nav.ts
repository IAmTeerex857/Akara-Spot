import { Banknote, House, ReceiptText, Route, Settings2, Store, Truck, Users } from "lucide-react";
import { WhatsAppIcon } from "./whatsapp-icon";
import type { Me } from "@/lib/types";

export const NAV = [
  { group: "", items: [{ href: "/", label: "Dashboard", icon: House }] },
  { group: "Sales", items: [
    { href: "/whatsapp", label: "WhatsApp", icon: WhatsAppIcon },
    { href: "/orders", label: "Orders", icon: ReceiptText },
    { href: "/customers", label: "Customers", icon: Users },
    { href: "/markets", label: "Markets", icon: Store },
  ] },
  { group: "Field", items: [
    { href: "/deliveries", label: "Deliveries", icon: Truck },
    { href: "/drivers", label: "Drivers & Routes", icon: Route },
  ] },
  { group: "Money", items: [{ href: "/expenses", label: "Expenses", icon: Banknote }] },
];
export const SETTINGS = { href: "/settings", label: "Settings", icon: Settings2 };
export const ALL = [...NAV.flatMap((g) => g.items), SETTINGS];
export const isActive = (href: string, path: string) => (href === "/" ? path === "/" : path.startsWith(href));
/** Drivers get their own runs and routes. Everyone else gets the full list. */
export const navFor = (me: Me) => (me.role === "driver" ? [{ group: "", items: [{ href: "/deliveries", label: "My runs", icon: Truck }, { href: "/drivers", label: "My routes", icon: Route }] }] : NAV);
