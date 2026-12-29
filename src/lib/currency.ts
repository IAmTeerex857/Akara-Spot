"use client";

import { useSyncExternalStore } from "react";
import { type Currency, type Rates, compact, convert, format, isCurrency, isRates } from "./money.ts";

/* Which currency this device shows amounts in, and today's rates. Both are kept, so a reload shows the right thing at once. */

const PICK = "akara-currency";
const RATES = "akara-rates";
const HOUR = 36e5;
interface State { picked: Currency; rates?: Rates; failed: boolean }
const START: State = { picked: "TRY", failed: false };
let state = START;
let opened = false;
let checked = 0;
let asking: Promise<void> | null = null;
const listeners = new Set<() => void>();
const set = (next: Partial<State>) => { state = { ...state, ...next }; listeners.forEach((l) => l()); };
const keep = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* Private windows may refuse. It still works until the page closes. */ } };

function read(): State {
  if (!opened && typeof window !== "undefined") {
    opened = true;
    try {
      const picked = localStorage.getItem(PICK);
      const rates: unknown = JSON.parse(localStorage.getItem(RATES) ?? "null");
      state = { picked: isCurrency(picked) ? picked : "TRY", rates: isRates(rates) ? rates : undefined, failed: false };
    } catch { /* Start with lira. */ }
  }
  return state;
}

/** Asks for the latest rates, at most once an hour. */
export function refreshRates(): Promise<void> {
  if (state.rates && Date.now() - checked < HOUR) return Promise.resolve();
  return (asking ??= (async () => {
    try {
      const res = await fetch("/api/rates", { signal: AbortSignal.timeout(15_000) });
      const rates: unknown = res.ok ? await res.json() : null;
      if (!isRates(rates)) throw new Error("No rates");
      checked = Date.now();
      keep(RATES, JSON.stringify(rates));
      set({ rates, failed: false });
    } catch {
      set({ failed: true });
    } finally {
      asking = null;
    }
  })());
}
export function pickCurrency(picked: Currency) {
  keep(PICK, picked);
  set({ picked });
  void refreshRates();
}

export function useMoney() {
  const { picked, rates, failed } = useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, read, () => START);
  // Without a rate there is nothing honest to show but lira.
  const id: Currency = rates ? picked : "TRY";
  const to = (n: number) => convert(n, id, rates);
  return {
    id, picked, rates, failed, to,
    /** A recorded amount, in the currency being shown. */
    amount: (n: number) => format(to(n), id),
    short: (n: number) => compact(to(n), id),
    /** For forms, which are always filled in in lira. */
    about: (n: number) => (id === "TRY" || !n ? undefined : `About ${format(to(n), id)}`),
  };
}
