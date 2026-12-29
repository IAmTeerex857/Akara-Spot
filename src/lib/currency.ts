"use client";

import { useSyncExternalStore } from "react";
import { type Currency, type Rates, compact, format, isCurrency, rateOf, readRates } from "./money.ts";

/* Which currency this device shows amounts in, and the latest rates. Both are kept, so a reload shows the right thing at once. */

const PICK = "akara-currency";
const RATES = "akara-rates";
const FRESH = 5 * 60_000;
interface State { picked: Currency; rates: Rates; failed: boolean }
const START: State = { picked: "TRY", rates: {}, failed: false };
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
      state = { picked: isCurrency(picked) ? picked : "TRY", rates: readRates(JSON.parse(localStorage.getItem(RATES) ?? "null")), failed: false };
    } catch { /* Start with lira. */ }
  }
  return state;
}

/** Asks for the latest rates, at most every five minutes. */
export function refreshRates(): Promise<void> {
  if (Date.now() - checked < FRESH) return Promise.resolve();
  return (asking ??= (async () => {
    try {
      const res = await fetch("/api/rates", { signal: AbortSignal.timeout(15_000) });
      const latest = readRates(res.ok ? await res.json() : null);
      if (!Object.keys(latest).length) throw new Error("No rates");
      // When one source is down, its last price stays, with the time it was taken.
      const rates = { ...state.rates, ...latest };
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
  const rate = rateOf(picked, rates);
  const id: Currency = rate ? picked : "TRY";
  const to = (n: number) => n * (rate ?? 1);
  return {
    id, picked, quote: id === "TRY" ? undefined : rates[id], failed, to,
    /** A recorded amount, in the currency being shown. */
    amount: (n: number) => format(to(n), id),
    short: (n: number) => compact(to(n), id),
    /** For forms, which are always filled in in lira. */
    about: (n: number) => (id === "TRY" || !n ? undefined : `About ${format(to(n), id)}`),
  };
}
