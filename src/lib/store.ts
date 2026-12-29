"use client";

import { createContext, useContext, useSyncExternalStore } from "react";
import type { Collection, DB, Product } from "./types.ts";
import { DB_VERSION, seed } from "./seed.ts";

/**
 * Phase 1 store: sample data in this browser. Phase 2 swaps the inside of this file for Supabase;
 * the screens only use useData(), upsert(), remove() and setProducts().
 */
const KEY = "akara-spot-v1";
let db: DB | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function read(): DB | null {
  try {
    const raw = localStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as DB) : null;
    return v?.version === DB_VERSION ? v : null;
  } catch {
    return null;
  }
}
function write(next: DB) {
  db = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* Private browsing or a full disk: keep working in memory. */
  }
  emit();
}
function snapshot(): DB {
  if (!db) {
    db = read();
    if (!db) {
      db = seed();
      try {
        localStorage.setItem(KEY, JSON.stringify(db));
      } catch {}
    }
  }
  return db;
}
function subscribe(l: () => void) {
  listeners.add(l);
  // Another tab saved something: lists update here, and open forms keep their own state.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    db = read() ?? db;
    emit();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

/** Null on the server and during hydration, then the data. */
export const useDB = () => useSyncExternalStore<DB | null>(subscribe, snapshot, () => null);
export const DataContext = createContext<DB | null>(null);
export function useData(): DB {
  const v = useContext(DataContext);
  if (!v) throw new Error("useData() must be used inside the app shell");
  return v;
}

export const newId = () => crypto.randomUUID();

export function upsert<C extends Collection>(c: C, rec: DB[C][number]) {
  const cur = snapshot();
  const list = cur[c] as { id: string }[];
  const next = list.some((r) => r.id === rec.id) ? list.map((r) => (r.id === rec.id ? rec : r)) : [...list, rec];
  write({ ...cur, [c]: next });
}
/** Removes a record and returns a function that puts it back. */
export function remove(c: Collection, id: string): () => void {
  const cur = snapshot();
  const list = cur[c] as { id: string }[];
  const rec = list.find((r) => r.id === id);
  write({ ...cur, [c]: list.filter((r) => r.id !== id) });
  return () => {
    if (rec) upsert(c, rec as never);
  };
}
export const setProducts = (products: Product[]) => write({ ...snapshot(), products });
export const resetData = () => write(seed());
