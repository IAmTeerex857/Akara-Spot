"use client";

import { AnimatePresence, motion } from "motion/react";
import dynamic from "next/dynamic";
import { createContext, type ReactNode, useCallback, useContext, useMemo, useRef, useState } from "react";
import { Check } from "lucide-react";
import type { Collection, Customer, DB, Driver, Expense, Market, Order, Route } from "@/lib/types";
import { setDeleted, useStore, whenFresh } from "@/lib/store";
import { Button, Dialog, Problem, icon, useSave } from "./ui";
import { OrderDetail, OrderForm, type OrderSource } from "./orders";
import { BatchForm } from "./batch";
import { CustomerForm, DriverForm, ExpenseForm, MarketForm, RouteForm } from "./forms";
import { CommandMenu } from "./command";

const QuickAdd = dynamic(() => import("./quick-add").then((m) => m.QuickAdd), { ssr: false });

export type Modal =
  | { t: "order"; order?: Order; from?: OrderSource }
  | { t: "detail"; id: string; link?: boolean }
  | { t: "batch"; list: OrderSource[] }
  | { t: "quick" }
  | { t: "command" }
  | { t: "expense"; rec?: Expense }
  | { t: "customer"; rec?: Customer }
  | { t: "market"; rec?: Market }
  | { t: "driver"; rec?: Driver }
  | { t: "route"; rec?: Route };
interface Ask {
  collection: Collection;
  id: string;
  title: string;
  note: string;
  done: string;
}
interface Actions {
  open: (m: Modal) => void | Promise<void>;
  askDelete: (a: Ask) => void;
  toast: (text: string, undo?: () => void) => void;
}
/** The same request with the latest version of the record in it. Null when someone has since deleted it. */
function refreshed(m: Modal, db: DB): Modal | null {
  const latest = <T extends { id: string }>(list: T[], r?: T) => (r ? list.find((x) => x.id === r.id) ?? null : undefined);
  const at = { expense: "expenses", customer: "customers", market: "markets", driver: "drivers", route: "routes" } as const;
  if (m.t === "order") { const order = latest(db.orders, m.order); return order === null ? null : { ...m, order }; }
  if (!(m.t in at)) return m;
  const rec = latest(db[at[m.t as keyof typeof at]] as { id: string }[], (m as { rec?: { id: string } }).rec);
  return rec === null ? null : ({ ...m, rec } as Modal);
}
const Ctx = createContext<Actions | null>(null);
export function useActions() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useActions() must be used inside the app shell");
  return v;
}

export function ActionsProvider({ children }: { children: ReactNode }) {
  const [modal, setModal] = useState<{ key: number; m: Modal } | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [note, setNote] = useState<{ key: number; text: string; undo?: () => void } | null>(null);
  const n = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const toast = useCallback((text: string, undo?: () => void) => {
    clearTimeout(timer.current);
    setNote({ key: ++n.current, text, undo });
    timer.current = setTimeout(() => setNote(null), undo ? 7000 : 3500);
  }, []);
  // Right after opening the app, what is on screen may be the copy from last time. Forms wait for the real thing.
  const { fresh } = useStore();
  const asked = useRef(0);
  const open = useCallback(async (m: Modal) => {
    const turn = ++asked.current;
    if (fresh || m.t === "detail" || m.t === "command") return setModal({ key: ++n.current, m });
    const slow = setTimeout(() => toast("Getting the latest records"), 400);
    const db = await whenFresh();
    clearTimeout(slow);
    if (turn !== asked.current) return;
    if (!db) return toast("No connection. Check your signal, then try again");
    const now = refreshed(m, db);
    if (now) setModal({ key: ++n.current, m: now });
    else toast("Someone has deleted that");
  }, [fresh, toast]);
  const value = useMemo(() => ({ open, toast, askDelete: setAsk }), [open, toast]);
  const key = modal?.key;
  const close = () => setModal((c) => (c?.key === key ? null : c));
  const m = modal?.m;

  return (
    <Ctx.Provider value={value}>
      {children}
      {m && (
        <div key={key}>
          {m.t === "order" && <OrderForm order={m.order} from={m.from} onClose={close} />}
          {m.t === "detail" && <OrderDetail id={m.id} link={m.link} onClose={close} />}
          {m.t === "batch" && <BatchForm list={m.list} onClose={close} />}
          {m.t === "quick" && <QuickAdd onClose={close} />}
          {m.t === "command" && <CommandMenu onClose={close} />}
          {m.t === "expense" && <ExpenseForm rec={m.rec} onClose={close} />}
          {m.t === "customer" && <CustomerForm rec={m.rec} onClose={close} />}
          {m.t === "market" && <MarketForm rec={m.rec} onClose={close} />}
          {m.t === "driver" && <DriverForm rec={m.rec} onClose={close} />}
          {m.t === "route" && <RouteForm rec={m.rec} onClose={close} />}
        </div>
      )}
      {ask && <ConfirmDelete ask={ask} toast={toast} onClose={() => setAsk(null)} />}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-[calc(96px+env(safe-area-inset-bottom))] z-50 flex justify-center lg:bottom-6">
        <AnimatePresence mode="popLayout">
          {note && (
            <motion.div key={note.key} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }} transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-auto flex min-h-12 items-center gap-3 rounded-2xl bg-iron py-1.5 pl-4 pr-2 text-on-iron shadow-pop">
              <Check {...icon} />
              <span className="pr-2">{note.text}</span>
              {note.undo && <button type="button" onClick={() => { note.undo?.(); setNote(null); }} className="press h-9 rounded-lg bg-on-iron/15 px-3 font-medium hover:bg-on-iron/25">Undo</button>}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </Ctx.Provider>
  );
}

function ConfirmDelete({ ask, toast, onClose }: { ask: Ask; toast: Actions["toast"]; onClose: () => void }) {
  const { busy, problem, run } = useSave();
  const undo = () => void setDeleted(ask.collection, ask.id, false).then(() => toast("Restored"), (e: Error) => toast(e.message));
  return (
    <Dialog kind="card" title={ask.title} onClose={onClose} footer={(shut) => (
      <div className="flex justify-end gap-2">
        <Button autoFocus onClick={shut}>Keep</Button>
        <Button variant="danger" disabled={busy} onClick={async () => { if (await run(() => setDeleted(ask.collection, ask.id, true))) { toast(ask.done, undo); shut(); } }}>{busy ? "Deleting" : "Delete"}</Button>
      </div>
    )}>
      {() => <><p className="text-ink-2">{ask.note}</p><Problem className="mt-3">{problem}</Problem></>}
    </Dialog>
  );
}
