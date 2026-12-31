"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { createContext, useContext, useSyncExternalStore } from "react";
import { lira } from "./money.ts";
import { openQueue, queued, setQueue, type WaitingRun } from "./queue.ts";
import { type Row, fromRow, runRow, toProduct, toRow, toShop } from "./rows.ts";
import { readSaved, writeSaved } from "./saved.ts";
import { supabase } from "./supabase/client.ts";
import type { Collection, DB, Me, Order, Product, Shop } from "./types.ts";

/* The records on screen, kept in step with the database. Forms hold their own state, so an update here never clears one. */

const COLLECTIONS: Collection[] = ["orders", "customers", "markets", "expenses", "drivers", "routes", "deliveries"];
/** Also loaded and kept live, but never edited or deleted like the rest. */
const LOADED = [...COLLECTIONS, "requests"] as const;
type Loaded = (typeof LOADED)[number];
interface State {
  db: DB | null;
  /** False while the records on screen are the copy this device kept from last time. */
  fresh: boolean;
  /** When that copy was kept. */
  savedAt?: number;
  failed: boolean;
}
const EMPTY: State = { db: null, fresh: false, failed: false };
let state: State = EMPTY;
const listeners = new Set<() => void>();
const set = (next: Partial<State>) => { state = { ...state, ...next }; listeners.forEach((l) => l()); if (next.db && state.fresh) keep(); };
export const useStore = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => state, () => EMPTY);

export const DataContext = createContext<DB | null>(null);
export function useData(): DB {
  const v = useContext(DataContext);
  if (!v) throw new Error("useData() must be used inside the app shell");
  return v;
}
/** Keeps a copy on this device a moment after things settle. Set while someone is signed in. */
let keep = () => {};
/** Forms start from what is on screen, so they wait for this. False when fresh records cannot be reached. */
export async function whenFresh(): Promise<DB | null> {
  if (!state.fresh) await load();
  return state.fresh ? state.db : null;
}
const needFresh = () => { if (!state.fresh) throw new Error("Still getting the latest records. Try again in a moment"); };
export const newId = () => crypto.randomUUID();

/* Errors, in words a person can act on */
interface ApiError { message: string; code?: string }
const offline = (e: ApiError) => !navigator.onLine || /failed to fetch|networkerror|load failed|fetch failed|aborted|timed? ?out/i.test(e.message);
function explain(e: ApiError): string {
  if (offline(e)) return "No connection. Check your signal, then try again";
  if (e.code === "22023") return e.message;
  if (e.code === "42501") return /^(Only|You)/.test(e.message) ? e.message : "Your login does not allow that";
  if (e.code === "PGRST301" || /jwt/i.test(e.message)) return "Your session ended. Sign in again";
  return "That did not save. Try again";
}
const fail = (e: ApiError): never => { throw new Error(explain(e)); };

/* Loading */
const PAGE = 1000;
async function all(table: Loaded): Promise<Row[]> {
  const wanted = (count?: "exact") => {
    const q = supabase().from(table).select("*", { count });
    // Requests that were dealt with stay in view for two weeks.
    return table === "requests" ? q.or(`status.in.(waiting,chatting),updated_at.gt.${new Date(Date.now() - 14 * 864e5).toISOString()}`) : q.is("deleted_at", null);
  };
  const page = (n: number, count?: "exact") => wanted(count).order("id").range(n * PAGE, (n + 1) * PAGE - 1);
  const first = await page(0, "exact");
  if (first.error) throw first.error;
  const rest = await Promise.all(Array.from({ length: Math.max(0, Math.ceil((first.count ?? 0) / PAGE) - 1) }, (_, i) => page(i + 1)));
  return [first, ...rest].flatMap((r) => { if (r.error) throw r.error; return r.data as Row[]; });
}

interface Change { table: string; row: Row }
let held: Change[] | null = null;
let loading: Promise<void> | null = null;
let loadedAt = 0;

export function load(): Promise<void> {
  return (loading ??= (async () => {
    held = [];
    try {
      const [products, settings, ...lists] = await Promise.all([
        supabase().from("products").select("*").order("sort"),
        supabase().from("settings").select("*").single(),
        ...LOADED.map(all),
      ]);
      if (products.error) throw products.error;
      if (settings.error) throw settings.error;
      const next = { products: products.data.map(toProduct), staffSeeFinancials: settings.data.staff_see_financials, shop: toShop(settings.data) } as DB;
      LOADED.forEach((c, i) => { (next[c] as unknown[]) = lists[i].map((r) => fromRow(c, r)); });
      loadedAt = Date.now();
      set({ db: next, fresh: true, failed: false });
    } catch {
      // Keep showing what is already here. Only a first load that fails needs a message.
      set({ failed: !state.fresh });
    } finally {
      const missed = held ?? [];
      held = null;
      loading = null;
      missed.forEach(apply);
    }
  })());
}

/** Big values that did not change are left out of live updates, so these are taken from what is already on screen. */
const BIG = ["messages", "reading", "cart", "items", "payments", "delivery", "stops"];

/** Puts one database row on screen, unless something newer is already there. */
function apply({ table, row }: Change) {
  // A load in progress may have read the table before this change, so show it now and again once the load lands.
  if (held) held.push({ table, row });
  const db = state.db;
  if (!db || !row) return;
  if (table === "settings") {
    // Staff may gain or lose expenses with this switch, so read everything again.
    const changed = db.staffSeeFinancials !== row.staff_see_financials;
    set({ db: { ...db, staffSeeFinancials: row.staff_see_financials, shop: toShop(row) } });
    if (changed) void load();
    return;
  }
  if (table === "products") return set({ db: { ...db, products: db.products.map((p) => (p.id === row.id ? toProduct(row) : p)) } });
  const c = table as Loaded;
  if (!LOADED.includes(c)) return;
  const rec = fromRow(c, row);
  const list = db[c] as { id: string; updatedAt?: number }[];
  const was = list.find((r) => r.id === rec.id);
  if (was?.updatedAt && rec.updatedAt && was.updatedAt > rec.updatedAt) return;
  const gaps = BIG.filter((k) => k in rec && !(k in row));
  // Nothing here to fill them from, so read it whole.
  if (gaps.length && !was && !row.deleted_at) return void load();
  for (const k of gaps) (rec as unknown as Row)[k] = (was as unknown as Row | undefined)?.[k];
  const next = row.deleted_at ? list.filter((r) => r.id !== rec.id) : was ? list.map((r) => (r.id === rec.id ? rec : r)) : [...list, rec];
  set({ db: { ...db, [c]: next } });
}

/** Loads, listens for other people's changes, and catches up after a lost connection. Returns a stop function. */
export function start(me: Me): () => void {
  openQueue(me.id);
  let channel: RealtimeChannel | undefined;
  let stopped = false;
  let saving: ReturnType<typeof setTimeout> | undefined;
  const signedIn = async () => (await supabase().auth.getSession()).data.session?.user.id === me.id && !stopped;
  keep = () => { clearTimeout(saving); saving = setTimeout(() => { if (state.db && state.fresh) void writeSaved(me, state.db, signedIn); }, 1000); };
  void readSaved(me).then((s) => { if (s && !stopped && !state.db) set({ db: s.db, savedAt: s.at }); });
  void load().then(() => syncRuns());
  void (async () => {
    await supabase().realtime.setAuth();
    if (stopped) return;
    channel = supabase().channel("records")
      .on("postgres_changes", { event: "*", schema: "public" }, (m) => apply({ table: m.table, row: m.new as Row }))
      // Sent once the database is really listening, also after a reconnect. Anything saved before that moment is read here.
      .on("system", {}, (m: { status?: string }) => { if (m.status === "ok") void load(); })
      .subscribe();
  })();
  const back = () => { void load().then(() => syncRuns()); };
  const seen = () => { if (document.visibilityState === "visible" && Date.now() - loadedAt > 30_000) back(); };
  const timer = setInterval(() => { if (queued().some((r) => !r.problem)) void syncRuns(); }, 20_000);
  window.addEventListener("online", back);
  document.addEventListener("visibilitychange", seen);
  return () => {
    stopped = true;
    clearTimeout(saving);
    keep = () => {};
    clearInterval(timer);
    window.removeEventListener("online", back);
    document.removeEventListener("visibilitychange", seen);
    if (channel) void supabase().removeChannel(channel);
    state = EMPTY;
  };
}

/* Saving. Each returns once the database has it, or throws an Error whose message can be shown. */
type Editable = keyof typeof toRow;
export async function save<C extends Editable>(c: C, rec: DB[C][number], isNew: boolean) {
  if (!isNew) needFresh();
  const row = (toRow[c] as (v: unknown) => Row)(rec);
  let r = isNew ? await supabase().from(c).insert({ id: rec.id, ...row }).select().single() : await supabase().from(c).update(row).eq("id", rec.id).select().single();
  // A retry after a dropped reply: the first try did land.
  if (r.error?.code === "23505") r = await supabase().from(c).select().eq("id", rec.id).single();
  if (r.error) return fail(r.error);
  apply({ table: c, row: r.data });
}
export async function saveOrder(o: Pick<Order, "id" | "channel" | "partyId" | "party" | "date" | "items" | "payment"> & Partial<Pick<Order, "fee" | "delivery" | "pre">>) {
  const { data, error } = await supabase().rpc("save_order", {
    p_id: o.id, p_channel: o.channel, p_party_id: o.partyId ?? null, p_party: o.party, p_date: o.date, p_payment: o.payment,
    p_fee: o.fee ?? null, p_delivery: o.delivery ?? null, p_pre: o.pre ?? null,
    p_items: o.items.map(({ productId, qty, unitPrice }) => ({ productId, qty, unitPrice })),
  });
  if (error) return fail(error);
  apply({ table: "orders", row: data });
  // An order made from a WhatsApp request has its id. The database has settled the request, so show that now.
  const db = state.db;
  if (db?.requests.some((r) => r.id === o.id && r.status === "waiting")) set({ db: { ...db, requests: db.requests.map((r) => (r.id === o.id ? { ...r, status: "ordered" } : r)) } });
}
/** Hands a pre-order over, so it counts as a sale from today. */
export async function deliverOrder(orderId: string, paid: boolean) {
  const { data, error } = await supabase().rpc("deliver_order", { p_order: orderId, p_paid: paid });
  if (error) return fail(error);
  apply({ table: "orders", row: data });
}
export async function recordPayment(orderId: string, paymentId: string, amount: number) {
  const { data, error } = await supabase().rpc("record_payment", { p_order: orderId, p_payment: paymentId, p_amount: amount });
  if (error) return fail(error);
  apply({ table: "orders", row: data });
}
/** Sets a WhatsApp request aside, or puts it back in the queue. */
export async function setWaiting(id: string, waiting: boolean) {
  const { data, error } = await supabase().rpc("set_request_waiting", { p_id: id, p_waiting: waiting });
  if (error) return fail(error);
  apply({ table: "requests", row: data });
}
/** Hands a chat to the helper, or takes it over. */
export async function setHelper(id: string, on: boolean) {
  const { data, error } = await supabase().rpc("set_request_helper", { p_id: id, p_on: on });
  if (error) return fail(error);
  apply({ table: "requests", row: data });
}
export async function setDeleted(c: Collection, id: string, deleted: boolean) {
  const { data, error } = await supabase().from(c).update({ deleted_at: deleted ? new Date().toISOString() : null }).eq("id", id).select().single();
  if (error) return fail(error);
  apply({ table: c, row: data });
}
export async function savePrices(products: Product[]) {
  needFresh();
  const done = await Promise.all(products.map((p) => supabase().from("products").update({ retail_price: p.retailPrice, wholesale_price: p.wholesalePrice }).eq("id", p.id).select().single()));
  done.forEach((r) => r.data && apply({ table: "products", row: r.data }));
  const bad = done.find((r) => r.error)?.error;
  if (bad) fail(bad);
}
export async function saveShop(v: Partial<Shop>) {
  const { data, error } = await supabase().from("settings").update({ ...(v.repliesOn !== undefined && { replies_on: v.repliesOn }), ...(v.areas && { areas: v.areas }), ...(v.bank !== undefined && { bank: v.bank }) }).eq("id", true).select().single();
  if (error) return fail(error);
  apply({ table: "settings", row: data });
}
export async function setStaffMoney(on: boolean) {
  const { data, error } = await supabase().from("settings").update({ staff_see_financials: on }).eq("id", true).select().single();
  if (error) return fail(error);
  apply({ table: "settings", row: data });
}

/* Runs, which must survive a market with no signal */
async function sendRun(run: WaitingRun): Promise<ApiError | null> {
  // The id is made on the phone, so sending the same run twice stores it once.
  const sent = await supabase().from("deliveries").upsert(runRow(run), { onConflict: "id", ignoreDuplicates: true });
  if (sent.error) return sent.error;
  const { data } = await supabase().from("deliveries").select().eq("id", run.id).maybeSingle();
  if (data) apply({ table: "deliveries", row: data });
  return null;
}
export async function logRun(run: WaitingRun): Promise<"saved" | "waiting"> {
  const error = navigator.onLine ? await sendRun(run) : { message: "Failed to fetch" };
  if (!error) return "saved";
  if (!offline(error)) return fail(error);
  try {
    setQueue([...queued(), run]);
  } catch {
    throw new Error("No signal, and this phone could not keep the run. Stay on this page and try again");
  }
  return "waiting";
}
let syncing = false;
export async function syncRuns() {
  if (syncing || !queued().length || !navigator.onLine) return;
  syncing = true;
  try {
    for (const run of queued()) {
      const error = await sendRun(run);
      if (error && offline(error)) break;
      setQueue(error ? queued().map((r) => (r.id === run.id ? { ...r, problem: explain(error) } : r)) : queued().filter((r) => r.id !== run.id));
    }
  } finally {
    syncing = false;
  }
}
export const dropRun = (id: string) => setQueue(queued().filter((r) => r.id !== id));

/* Owner tools */
export interface Deleted { collection: Collection; id: string; label: string; at: number }
export async function recentlyDeleted(): Promise<Deleted[]> {
  const lists = await Promise.all(COLLECTIONS.map(async (c) => {
    const { data, error } = await supabase().from(c).select("*").not("deleted_at", "is", null).order("deleted_at", { ascending: false }).limit(20);
    if (error) return fail(error);
    return (data as Row[]).map((r) => ({ collection: c, id: r.id, at: Date.parse(r.deleted_at), label: c === "orders" ? `${r.party}, ${lira(r.total)}` : c === "expenses" ? `${r.description}, ${lira(r.amount)}` : c === "deliveries" ? `${r.driver_name}, ${r.route}` : r.name }));
  }));
  return lists.flat().sort((a, b) => b.at - a.at).slice(0, 30);
}
export async function fullBackup(): Promise<string> {
  const out: Record<string, Row[]> = {};
  for (const t of ["products", "settings", ...LOADED]) {
    out[t] = [];
    for (let n = 0; ; n++) {
      const { data, error } = await supabase().from(t).select("*").order("id").range(n * PAGE, (n + 1) * PAGE - 1);
      if (error) return fail(error);
      out[t].push(...(data as Row[]));
      if (data.length < PAGE) break;
    }
  }
  return JSON.stringify({ business: "Akara Spot", takenAt: new Date().toISOString(), ...out }, null, 1);
}
