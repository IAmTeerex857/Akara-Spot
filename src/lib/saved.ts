"use client";

import type { DB, Me } from "./types.ts";

/* The last records seen on this device, so the app opens with something to show while fresh ones load.
   Shown only after the server has confirmed who is signed in, and removed at sign-out. */

/** Raise this whenever the shape of DB changes, so an old copy is never read as the new shape. */
const SHAPE = 2;
const KEEP_DAYS = 7;
interface Saved { who: string; shape: number; at: number; db: DB }
const whoIs = (me: Pick<Me, "id" | "role">) => `${me.id}:${me.role}`;
/** Goes up at every wipe, so a write that was already on its way does not land after it. */
let wipes = 0;

async function records<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((yes, no) => {
    const r = indexedDB.open("akara", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("records");
    r.onsuccess = () => yes(r.result);
    r.onerror = () => no(r.error);
  });
  try {
    return await new Promise<T>((yes, no) => {
      const t = db.transaction("records", mode);
      const r = work(t.objectStore("records"));
      t.oncomplete = () => yes(r.result);
      t.onabort = t.onerror = () => no(t.error);
    });
  } finally {
    db.close();
  }
}

/* A device that cannot store anything just loads as it did before, so failures here are quiet. */
export async function readSaved(me: Pick<Me, "id" | "role">): Promise<{ db: DB; at: number } | null> {
  try {
    const s = await records<Saved | undefined>("readonly", (r) => r.get("latest"));
    return s && s.who === whoIs(me) && s.shape === SHAPE && Date.now() - s.at < KEEP_DAYS * 864e5 ? s : null;
  } catch {
    return null;
  }
}
export async function writeSaved(me: Pick<Me, "id" | "role">, db: DB, stillSignedIn: () => Promise<boolean>) {
  const before = wipes;
  try {
    if (!(await stillSignedIn()) || before !== wipes) return;
    await records("readwrite", (r) => r.put({ who: whoIs(me), shape: SHAPE, at: Date.now(), db } satisfies Saved, "latest"));
  } catch {}
}
export async function wipeSaved() {
  wipes++;
  try { await records("readwrite", (r) => r.clear()); } catch {}
}
