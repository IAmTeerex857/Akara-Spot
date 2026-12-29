"use client";

import { useEffect } from "react";
import { pickCurrency, refreshRates, useMoney } from "@/lib/currency";
import { BUSINESS_TZ, formatDate, today } from "@/lib/dates";
import { CURRENCIES, currency } from "@/lib/money";
import { cx } from "./ui";

/** The time for a price from today, the day for an older one. */
function when(at: string) {
  const d = new Date(at);
  return today(d) === today() ? d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: BUSINESS_TZ }) : formatDate(today(d)).replace(/^[TY]/, (c) => c.toLowerCase());
}

/** Shows every amount in another currency. Records stay in lira. */
export function CurrencyToggle() {
  const { id, picked, quote, failed } = useMoney();
  useEffect(() => {
    const check = () => { if (document.visibilityState === "visible") void refreshRates(); };
    check();
    const every = setInterval(check, 5 * 60_000);
    document.addEventListener("visibilitychange", check);
    return () => { clearInterval(every); document.removeEventListener("visibilitychange", check); };
  }, []);
  const i = CURRENCIES.findIndex((c) => c.id === id);
  return (
    <>
      <p role="status" className="fig text-right text-[13px] text-ink-3 empty:hidden max-sm:order-last max-sm:w-full">
        {picked !== id ? (failed ? "Could not get exchange rates, so this is lira" : "Getting exchange rates") : quote && (
          <>
            {/* Said the way people say it: one dollar is so many lira, one lira is so many naira. */}
            {quote.rate < 1 ? `${currency(id).symbol}1 = ₺${(1 / quote.rate).toFixed(2)}` : `₺1 = ${currency(id).symbol}${quote.rate.toFixed(2)}`}, {when(quote.at)}
            {/* The naira source is free in return for this link. */}
            {id === "NGN" && <>, street rate from <a href="https://tradenaira.com" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-ink">tradeNAIRA</a></>}
          </>
        )}
      </p>
      <div role="group" aria-label="Show amounts in" className="relative grid shrink-0 grid-cols-4 rounded-xl bg-line p-1">
        <span aria-hidden className="absolute inset-y-1 left-1 w-[calc((100%-8px)/4)] rounded-lg bg-surface shadow-card transition-transform duration-250 ease-out" style={{ transform: `translateX(${i * 100}%)` }} />
        {CURRENCIES.map((c) => (
          <button key={c.id} type="button" aria-pressed={c.id === id} aria-label={c.name} title={c.name} onClick={() => pickCurrency(c.id)} className={cx("relative grid h-10 w-10 place-items-center max-[359px]:w-9 rounded-lg text-[15px] font-medium transition-colors lg:h-8", c.id === id ? "text-ink" : "text-ink-3 hover:text-ink")}>{c.symbol}</button>
        ))}
      </div>
    </>
  );
}
