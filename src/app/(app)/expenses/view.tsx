"use client";

import { useMemo } from "react";
import { Download, Pencil, Plus } from "lucide-react";
import { useActions } from "@/components/actions";
import { RankBars } from "@/components/charts";
import { Badge, Button, Card, CardHead, DeleteButton, EmptyState, IconButton, PageHeader, Pager, icon, usePage } from "@/components/ui";
import { count, newestFirst, sum } from "@/lib/calc";
import { useMoney } from "@/lib/currency";
import { download, expensesCSV } from "@/lib/csv";
import { formatDate, today } from "@/lib/dates";
import { useMe } from "@/lib/me";
import { useData } from "@/lib/store";
import { EXPENSE_CATEGORIES } from "@/lib/types";

export function Expenses() {
  const db = useData();
  const { amount } = useMoney();
  const { open, askDelete } = useActions();
  const money = useMe().role === "owner" || db.staffSeeFinancials;
  const pg = usePage(useMemo(() => newestFirst(db.expenses), [db.expenses]));
  const total = sum(db.expenses.map((e) => e.amount));
  const by = EXPENSE_CATEGORIES.map((c) => ({ id: c, label: c, value: sum(db.expenses.filter((e) => e.category === c).map((e) => e.amount)) })).filter((r) => r.value).sort((a, b) => b.value - a.value);
  return (
    <>
      <PageHeader title="Expenses" note={money ? count(db.expenses.length, "expense") : "You see the expenses you add"}>
        <Button onClick={() => download(`akara-expenses-${today()}.csv`, expensesCSV(db))} disabled={!db.expenses.length}><Download {...icon} />Export CSV</Button>
        <Button variant="primary" onClick={() => open({ t: "expense" })}><Plus {...icon} />Add expense</Button>
      </PageHeader>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="max-xl:order-2">
          <ul className="divide-y divide-line">
            {pg.rows.map((e) => (
              <li key={e.id} className="flex items-center gap-3 py-3 pl-5 pr-2 md:gap-6 md:pl-6 md:pr-4">
                <div className="min-w-0 flex-1"><p className="truncate font-medium">{e.desc}</p><p className="text-[13px] text-ink-3">{formatDate(e.date)}<span className="md:hidden">, {e.category}</span></p></div>
                <span className="w-28 max-md:hidden"><Badge>{e.category}</Badge></span>
                <p className="fig shrink-0 text-right md:w-28">{amount(e.amount)}</p>
                <span className="flex"><IconButton label={`Edit ${e.desc}`} onClick={() => open({ t: "expense", rec: e })}><Pencil {...icon} /></IconButton>
                <DeleteButton label={`Delete ${e.desc}`} className="max-md:-ml-2" onClick={() => askDelete({ collection: "expenses", id: e.id, title: "Delete this expense?", note: `${e.desc}, ${amount(e.amount)}. Net profit will go up by the same amount.`, done: "Expense deleted" })} /></span>
              </li>
            ))}
          </ul>
          {!pg.rows.length && <EmptyState title="No expenses yet" note={money ? "Add what the business spends to see net profit" : "Add what the business spends"} />}
          <Pager {...pg} />
        </Card>
        {money && by.length > 0 && <Card><CardHead title="Where the money goes" className="pb-0" /><p className="fig px-5 pb-5 pt-1 text-[32px] leading-10 tracking-[-0.03em] md:px-6">{amount(total)}</p><div className="px-5 pb-6 md:px-6"><RankBars rows={by} unit={amount} /></div></Card>}
      </div>
    </>
  );
}
