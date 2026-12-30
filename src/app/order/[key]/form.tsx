"use client";

import { type ReactNode, useRef, useState } from "react";
import { Check, LocateFixed, X } from "lucide-react";
import { Logo } from "@/components/logo";
import { Arcs, Button, Problem, QtyInput, Rolling, Segmented, Select, cx, icon } from "@/components/ui";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { ADDRESS, MAP, MOST } from "@/lib/chat";
import { count, sum } from "@/lib/calc";
import { lira } from "@/lib/money";
import type { Area, PayBy } from "@/lib/types";
import { type Placed, placeOrder } from "./actions";

const CHAT = "https://wa.me/905338329778";
type Point = { lat: number; lng: number };
interface Start { items: { productId: string; qty: number }[]; how?: "delivery" | "pickup"; area?: string; address: string; place?: Point; pay?: PayBy }
type Gap = "items" | "how" | "area" | "address" | "pay";
const WHY: Record<Extract<Placed, { ok: false }>["why"], string> = {
  closed: "This page has expired. Send us a message on WhatsApp and we will send you a new one", incomplete: "Something is missing. Check your order, then send it again",
  price: "Our prices have just changed. Reload the page to see the new ones", busy: "We are still answering you in the chat. Wait a moment, then try again", error: "That did not go through. Try again",
};
const chatLink = "press inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-accent px-6 text-[15px] font-medium text-white hover:bg-accent-hover";

export function Finished({ state }: { state: "closed" | "placed" | "ordered" }) {
  const [title, note] = { closed: ["This page has expired", "Send us a message on WhatsApp and we will send you a new one."], placed: ["We have your order", "Someone will check it and confirm it on WhatsApp soon. Please wait for that before you pay. To change it, use the buttons in the chat."], ordered: ["Your order is confirmed", "We are taking care of it. Look in the chat for updates, or write to us there to order again."] }[state];
  return (
    <main className="relative grid min-h-dvh place-content-center justify-items-center overflow-hidden px-6 pb-40 pt-10 text-center">
      <Logo className="mb-8 h-24 text-accent-ink" />
      <h1 className="text-[28px] leading-9 tracking-[-0.03em]">{title}</h1>
      <p className="mb-7 mt-2 max-w-[340px] text-base leading-6 text-ink-2">{note}</p>
      <a href={CHAT} className={chatLink}><WhatsAppIcon {...icon} size={18} />{state === "closed" ? "Open WhatsApp" : "Back to the chat"}</a>
      <Arcs className="pointer-events-none absolute -bottom-px left-1/2 w-80 -translate-x-1/2 text-line" />
    </main>
  );
}

function Part({ title, gap, children }: { title: string; gap?: string; children: ReactNode }) {
  return <section className="grid gap-3"><h2 className="text-lg leading-6 tracking-[-0.02em]">{title}</h2>{children}{gap && <p role="alert" className="text-sm text-bad">{gap}</p>}</section>;
}

/** Everything a customer has to decide, on one page. */
export function OrderPage({ id, name, products, areas, bank, link, last, start }: { id: string; name: string; products: { id: string; name: string; price: number }[]; areas: Area[]; bank: boolean; link: boolean; last: { productId: string; qty: number }[]; start: Start }) {
  const [qty, setQty] = useState<Record<string, number>>(() => Object.fromEntries(start.items.map((i) => [i.productId, i.qty])));
  const [how, setHow] = useState(start.how ?? "delivery");
  const [area, setArea] = useState(start.area ?? "");
  const [address, setAddress] = useState(start.address);
  const [place, setPlace] = useState(start.place);
  const [finding, setFinding] = useState<"busy" | "no">();
  const [pay, setPay] = useState<PayBy | undefined>(start.pay);
  const [gaps, setGaps] = useState<Partial<Record<Gap, string>>>({});
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState<string>(), [sent, setSent] = useState(false);
  const form = useRef<HTMLDivElement>(null);
  const free = areas.every((a) => !a.fee), bring = how === "delivery";
  const items = products.filter((p) => qty[p.id] > 0).map((p) => ({ productId: p.id, name: p.name, qty: qty[p.id], price: p.price }));
  const fee = bring ? (areas.find((a) => a.id === area)?.fee ?? 0) : 0, total = sum(items.map((i) => i.qty * i.price)) + fee;
  const again = last.flatMap((i) => { const p = products.find((x) => x.id === i.productId); return p ? [{ ...i, name: p.name }] : []; });
  const ways: [PayBy, string, string][] = [["cash", bring ? "Cash on delivery" : "Cash when you collect", "In lira"], ...(bank ? [["bank", "Bank transfer", "In naira. We send the details once we confirm"] as [PayBy, string, string]] : []), ...(link ? [["link", "Pay online", "Card or transfer. We send a link once we confirm"] as [PayBy, string, string]] : [])];
  const clear = (g: Gap) => { setGaps((v) => ({ ...v, [g]: undefined })); setProblem(undefined); };

  const locate = () => {
    if (!navigator.geolocation) return setFinding("no");
    setFinding("busy");
    navigator.geolocation.getCurrentPosition((p) => { setPlace({ lat: p.coords.latitude, lng: p.coords.longitude }); setFinding(undefined); }, () => setFinding("no"), { enableHighAccuracy: true, timeout: 12_000 });
  };
  const send = async () => {
    if (busy) return;
    const g: typeof gaps = {};
    if (!items.length) g.items = "Choose at least one thing";
    if (bring && !free && !area) g.area = "Choose your area";
    if (bring && address.trim().length < 4) g.address = "Tell us where to bring it";
    if (!pay) g.pay = "Choose how you will pay";
    setGaps(g);
    const first = (["items", "area", "address", "pay"] as const).find((k) => g[k]);
    if (first) return form.current?.querySelector(`[data-part=${first}]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    setBusy(true);
    setProblem(undefined);
    const r = await placeOrder(id, { items: items.map(({ productId, qty }) => ({ productId, qty })), how, ...(bring && { area: area || undefined, address, place }), pay: pay!, total }).catch(() => null);
    setBusy(false);
    if (r?.ok) { setSent(true); window.scrollTo(0, 0); } else setProblem(r ? WHY[r.why] : "No connection. Check your signal, then try again");
  };
  if (sent) return <Finished state="placed" />;

  return (
    <main className="mx-auto w-full max-w-[560px] px-4 pb-44 pt-5 text-base leading-6 sm:pt-8">
      <Logo className="h-14 text-accent-ink" />
      <h1 className="mb-5 mt-5 text-[28px] leading-9 tracking-[-0.03em]">{name ? `What would you like, ${name}?` : "What would you like?"}</h1>
      <div ref={form} className="grid gap-8">
        <div data-part="items">
          <Part title="Menu" gap={gaps.items}>
            {again.length > 0 && !items.length && (
              <div className="flex items-center justify-between gap-3 rounded-2xl bg-accent-soft py-3 pl-4 pr-3 text-accent-ink">
                <p className="min-w-0 text-sm"><span className="block font-medium">Same as last time?</span>{again.map((i) => `${i.qty} ${i.name}`).join(", ")}</p>
                <Button variant="primary" onClick={() => { setQty(Object.fromEntries(again.map((i) => [i.productId, i.qty]))); clear("items"); }}>Add these</Button>
              </div>
            )}
            <ul className="divide-y divide-line overflow-hidden rounded-[20px] border border-line bg-surface">
              {products.map((p) => (
                <li key={p.id} className="flex items-center gap-3 p-3">
                  {/* Already small, so there is nothing to wait for. eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/menu/small/${p.id}.jpg`} alt="" width={76} height={76} className="size-[76px] shrink-0 rounded-xl bg-sunken object-cover" />
                  <div className="min-w-0 flex-1"><p className="font-medium leading-5">{p.name}</p><p className="fig text-sm text-ink-3">{lira(p.price)}</p></div>
                  {qty[p.id] > 0
                    ? <QtyInput label={p.name} className="!w-[124px]" value={qty[p.id]} onChange={(n) => { setQty((q) => ({ ...q, [p.id]: Math.min(n, MOST) })); clear("items"); }} />
                    : <Button aria-label={`Add ${p.name}`} className="w-[124px]" onClick={() => { setQty((q) => ({ ...q, [p.id]: 1 })); clear("items"); }}>Add</Button>}
                </li>
              ))}
            </ul>
            <p className="text-[13px] text-ink-3">The pictures are only a guide</p>
          </Part>
        </div>

        <Part title="How do you get it?">
          <Segmented full label="How you get it" value={how} onChange={(v) => { setHow(v); clear("address"); }} options={[{ id: "delivery", label: free ? "Free delivery" : "Delivery" }, { id: "pickup", label: "I will collect" }]} />
          {bring ? (
            <>
              {!free && <div data-part="area"><Select aria-label="Your area" value={area} aria-invalid={gaps.area ? true : undefined} onChange={(e) => { setArea(e.target.value); clear("area"); }}><option value="">Choose your area</option>{areas.map((a) => <option key={a.id} value={a.id}>{a.name}, {lira(a.fee)}</option>)}</Select><p className="mt-1.5 text-[13px] text-ink-3">Not on the list? Ask us in the chat</p>{gaps.area && <p role="alert" className="text-sm text-bad">{gaps.area}</p>}</div>}
              <div data-part="address" className="grid gap-2">
                <textarea aria-label="Where to bring it" aria-invalid={gaps.address ? true : undefined} rows={3} maxLength={400} autoComplete="street-address" value={address} onChange={(e) => { setAddress(e.target.value); clear("address"); }} placeholder="Area, street, building and door number" className="w-full resize-none rounded-xl border border-line-strong bg-surface px-3.5 py-3 text-base placeholder:text-ink-3 focus:border-accent-ink focus:outline-2 focus:outline-accent-ink/25 aria-invalid:border-bad" />
                {gaps.address && <p role="alert" className="text-sm text-bad">{gaps.address}</p>}
                {place ? (
                  <p className="flex items-center gap-2 text-sm text-good"><Check {...icon} />Your location is added<button type="button" aria-label="Remove my location" onClick={() => setPlace(undefined)} className="press grid size-11 place-items-center rounded-lg text-ink-3"><X {...icon} /></button></p>
                ) : <Button className="justify-self-start" disabled={finding === "busy"} onClick={locate}><LocateFixed {...icon} />{finding === "busy" ? "Finding you" : "Add my location"}</Button>}
                {finding === "no" && <p role="status" className="text-sm text-ink-3">We could not get your location. The address is enough</p>}
              </div>
            </>
          ) : <p className="rounded-xl bg-sunken p-3.5 text-sm text-ink-2">Collect it from {ADDRESS}, at any hour. <a href={MAP} target="_blank" rel="noreferrer" className="font-medium text-accent-ink underline underline-offset-2">Open the map</a></p>}
        </Part>

        <div data-part="pay">
          <Part title="How will you pay?" gap={gaps.pay}>
            <div role="radiogroup" aria-label="How will you pay?" className="grid gap-2">
              {ways.map(([k, label, note]) => (
                <label key={k} className={cx("press flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border bg-surface px-3.5 py-2.5", pay === k ? "border-accent-ink" : "border-line-strong")}>
                  <input type="radio" name="pay" value={k} checked={pay === k} onChange={() => { setPay(k); clear("pay"); }} className="size-5 accent-[var(--accent)]" />
                  <span><span className="block font-medium leading-5">{label}</span><span className="block text-[13px] leading-[18px] text-ink-3">{note}</span></span>
                </label>
              ))}
            </div>
          </Part>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface">
        <div className="mx-auto w-full max-w-[560px] px-4 pb-[max(14px,env(safe-area-inset-bottom))] pt-3">
          <Problem className="mb-3">{problem}</Problem>
          <div className="flex items-center justify-between gap-4">
            <div><p className="text-[13px] leading-5 text-ink-3">{items.length ? count(sum(items.map((i) => i.qty)), "item") : "Total"}{fee > 0 && `, ${lira(fee)} delivery`}</p><p className="fig text-2xl leading-7 tracking-[-0.02em]"><Rolling text={lira(total)} /></p></div>
            <Button variant="primary" size="lg" disabled={busy} onClick={send} className="min-w-40">{busy ? "Sending" : "Send order"}</Button>
          </div>
        </div>
      </div>
    </main>
  );
}
