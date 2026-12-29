"use client";

import { useState } from "react";
import { useActions } from "@/components/actions";
import { ThemeToggle } from "@/components/shell";
import { Button, Card, CardHead, Dialog, MoneyInput, PageHeader } from "@/components/ui";
import { resetData, setProducts, useData } from "@/lib/store";

export function Settings() {
  const { products } = useData();
  const { toast } = useActions();
  const [draft, setDraft] = useState(products);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(products);
  const set = (id: string, patch: object) => { setError(false); setDraft((d) => d.map((p) => (p.id === id ? { ...p, ...patch } : p))); };
  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid max-w-3xl gap-4">
        <Card>
          <CardHead title="Prices" note="These are placeholders until the owner confirms real ones. Past orders keep the price they were sold at" />
          <div className="px-5 pb-5 md:px-6">
            <div className="grid grid-cols-[minmax(0,1fr)_104px_104px] items-center gap-3 border-b border-line pb-2 text-[13px] text-ink-3 md:grid-cols-[minmax(0,1fr)_150px_150px]"><span>Product</span><span>Retail</span><span>Wholesale</span></div>
            {draft.map((p) => (
              <div key={p.id} className="grid grid-cols-[minmax(0,1fr)_104px_104px] items-center gap-3 border-b border-line py-2.5 md:grid-cols-[minmax(0,1fr)_150px_150px]">
                <span className="font-medium">{p.name}</span>
                <MoneyInput aria-label={`${p.name} retail price`} aria-invalid={error && !p.retailPrice ? true : undefined} value={p.retailPrice} onChange={(retailPrice) => set(p.id, { retailPrice })} />
                <MoneyInput aria-label={`${p.name} wholesale price`} aria-invalid={error && !p.wholesalePrice ? true : undefined} value={p.wholesalePrice} onChange={(wholesalePrice) => set(p.id, { wholesalePrice })} />
              </div>
            ))}
            {error && <p role="alert" className="mt-3 text-[13px] text-bad">Every price needs to be above zero</p>}
            <div className="mt-4 flex flex-wrap justify-between gap-2">
              <Button onClick={() => setDraft((d) => d.map((p) => ({ ...p, wholesalePrice: Math.round(p.retailPrice * 0.8) })))}>Set wholesale to 80% of retail</Button>
              <Button variant="primary" disabled={!dirty} onClick={() => { if (draft.some((p) => !p.retailPrice || !p.wholesalePrice)) return setError(true); setProducts(draft); toast("Prices saved for new orders"); }}>Save prices</Button>
            </div>
          </div>
        </Card>
        <Card className="flex flex-wrap items-center justify-between gap-4 p-5 md:px-6"><div><h2 className="text-base">Appearance</h2><p className="text-[13px] text-ink-3">Follows your device until you choose</p></div><div className="w-full sm:w-60"><ThemeToggle /></div></Card>
        <Card className="flex flex-wrap items-center justify-between gap-4 p-5 md:px-6"><div className="min-w-0 flex-1 basis-64"><h2 className="text-base">Sample data</h2><p className="text-[13px] text-ink-3">Everything here is made up and saved only in this browser, until the database is connected</p></div><Button onClick={() => setAsking(true)}>Reset sample data</Button></Card>
      </div>
      {asking && (
        <Dialog kind="card" title="Reset sample data?" onClose={() => setAsking(false)} footer={(close) => <div className="flex justify-end gap-2"><Button autoFocus onClick={close}>Keep</Button><Button variant="danger" onClick={() => { resetData(); toast("Sample data reset"); close(); }}>Reset</Button></div>}>
          {() => <p className="text-ink-2">Anything you added or changed in this browser will be replaced.</p>}
        </Dialog>
      )}
    </>
  );
}
