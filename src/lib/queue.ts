"use client";

import { useSyncExternalStore } from "react";
import type { DeliveryStop } from "./types.ts";

/** Runs saved without signal wait on this phone, per login, until they reach the database. */
export interface WaitingRun {
  id: string;
  date: string;
  driverId: string;
  driverName: string;
  route: string;
  stops: DeliveryStop[];
  /** Why the database refused it, if it did. */
  problem?: string;
}
const NONE: WaitingRun[] = [];
let key = "";
let list: WaitingRun[] = NONE;
const listeners = new Set<() => void>();

export function openQueue(userId: string) {
  key = `akara-runs-${userId}`;
  try {
    list = JSON.parse(localStorage.getItem(key) ?? "[]") as WaitingRun[];
  } catch {
    list = NONE;
  }
  listeners.forEach((l) => l());
}
/** Throws when the phone cannot store it, so a run is never reported as safe when it is not. */
export function setQueue(next: WaitingRun[]) {
  localStorage.setItem(key, JSON.stringify(next));
  list = next;
  listeners.forEach((l) => l());
}
export const queued = () => list;
export const useQueue = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, queued, () => NONE);
