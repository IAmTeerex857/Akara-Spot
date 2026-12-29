"use client";

import { useRouter } from "next/navigation";
import { type ComponentType, useMemo, useState } from "react";
import { Banknote, type LucideProps, Plus, ReceiptText, Search, Store, Truck, Users } from "lucide-react";
import { WhatsAppIcon } from "./whatsapp-icon";
import { balanceOf, byName, newestFirst, sum } from "@/lib/calc";
import { useMoney } from "@/lib/currency";
import { formatDate } from "@/lib/dates";
import { useData } from "@/lib/store";
import { useActions } from "./actions";
import { itemsText } from "./orders";
import { ALL } from "./nav";
import { Dialog, cx, icon } from "./ui";

interface Hit { key: string; label: string; note?: string; group: string; icon: ComponentType<LucideProps>; run: () => void }

export function CommandMenu({ onClose }: { onClose: () => void }) {
  const db = useData();
  const { amount } = useMoney();
  const router = useRouter();
  const { open } = useActions();
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const hits = useMemo<Hit[]>(() => {
    const go = (href: string) => () => router.push(href);
    const s = q.trim().toLowerCase();
    const has = (...t: string[]) => t.some((x) => x.toLowerCase().includes(s));
    const actions: Hit[] = [
      { key: "a1", group: "Add", label: "New order", icon: Plus, run: () => open({ t: "order" }) },
      { key: "a2", group: "Add", label: "Add from WhatsApp", icon: WhatsAppIcon, run: () => open({ t: "quick" }) },
      { key: "a3", group: "Add", label: "Log a delivery run", icon: Truck, run: go("/deliveries/new") },
      { key: "a4", group: "Add", label: "Add expense", icon: Banknote, run: () => open({ t: "expense" }) },
    ];
    const pages = ALL.map<Hit>((p) => ({ key: p.href, group: "Go to", label: p.label, icon: p.icon, run: go(p.href) }));
    if (!s) return [...actions, ...pages];
    return [
      ...actions.filter((a) => has(a.label)),
      ...pages.filter((p) => has(p.label)),
      ...byName(db.markets).filter((m) => has(m.name, m.contact, m.location)).slice(0, 4).map<Hit>((m) => {
        const owed = sum(db.orders.filter((o) => o.channel === "market" && (o.partyId === m.id || o.party === m.name)).map(balanceOf));
        return { key: m.id, group: "Markets", label: m.name, note: owed ? `${amount(owed)} owed` : m.location, icon: Store, run: go(`/orders?q=${encodeURIComponent(m.name)}`) };
      }),
      ...byName(db.customers).filter((c) => has(c.name)).slice(0, 4).map<Hit>((c) => ({ key: c.id, group: "Customers", label: c.name, icon: Users, run: () => open({ t: "customer", rec: c }) })),
      ...newestFirst(db.orders).filter((o) => has(o.party, itemsText(o))).slice(0, 5).map<Hit>((o) => ({ key: o.id, group: "Orders", label: `${o.party}, ${amount(o.total)}`, note: formatDate(o.date), icon: ReceiptText, run: () => open({ t: "detail", id: o.id }) })),
    ];
  }, [q, db, open, router]);
  const run = (h: Hit | undefined, close: () => void) => { if (h) { close(); h.run(); } };
  return (
    <Dialog kind="card" title="Search" onClose={onClose} className="!top-[10dvh] md:!max-w-[560px]">
      {(close) => (
        <>
          <div className="sticky top-0 z-10 bg-surface pb-3">
            <Search {...icon} className="absolute left-3.5 top-4 text-ink-3" />
            <input autoFocus role="combobox" aria-expanded aria-controls="hits" aria-activedescendant={hits[at] ? `hit-${at}` : undefined} aria-label="Search" placeholder="Orders, markets, customers, pages" value={q} onChange={(e) => { setQ(e.target.value); setAt(0); }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") { e.preventDefault(); setAt(Math.min(hits.length - 1, at + 1)); }
                if (e.key === "ArrowUp") { e.preventDefault(); setAt(Math.max(0, at - 1)); }
                if (e.key === "Enter") { e.preventDefault(); run(hits[at], close); }
              }} className="h-12 w-full rounded-xl bg-sunken pl-10 pr-3 text-base outline-none" />
          </div>
          <ul id="hits" role="listbox" aria-label="Results">
            {hits.map((h, i) => (
              <li key={h.key} role="presentation">
                {h.group !== hits[i - 1]?.group && <p className="px-3 pb-1 pt-3 text-xs text-ink-3">{h.group}</p>}
                <div id={`hit-${i}`} role="option" aria-selected={i === at} ref={(el) => { if (i === at) el?.scrollIntoView({ block: "nearest" }); }} onClick={() => run(h, close)} onMouseMove={() => setAt(i)} className={cx("flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3", i === at && "bg-sunken")}>
                  <h.icon {...icon} className="text-ink-3" /><span className="min-w-0 flex-1 truncate">{h.label}</span>{h.note && <span className="fig shrink-0 text-[13px] text-ink-3">{h.note}</span>}
                </div>
              </li>
            ))}
          </ul>
          {!hits.length && <p className="py-8 text-center text-ink-3">Nothing matches “{q}”</p>}
        </>
      )}
    </Dialog>
  );
}
