"use client";

import { createContext, useContext } from "react";
import type { Me } from "./types.ts";

export const MeContext = createContext<Me | null>(null);
export function useMe(): Me {
  const v = useContext(MeContext);
  if (!v) throw new Error("useMe() must be used inside the app shell");
  return v;
}
/* These only decide what to show. The database enforces the same rules. */
export const isOffice = (me: Me) => me.role !== "driver";
export const homeOf = (me: Me) => (me.role === "driver" ? "/deliveries" : "/");
export const mayOpen = (me: Me, path: string) => me.role !== "driver" || ["/deliveries", "/drivers", "/settings"].some((p) => path === p || path.startsWith(`${p}/`));
