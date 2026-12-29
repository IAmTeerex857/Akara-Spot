"use client";

import { useId, useState } from "react";
import { Input, cx } from "./ui";

export interface Option {
  id: string;
  name: string;
  note?: string;
}
/** Text field with saved names underneath. Anything typed is allowed. */
export function PartyInput({ value, onChange, options, placeholder, ...aria }: { value: string; onChange: (name: string, id?: string) => void; options: Option[]; placeholder?: string; id: string; "aria-invalid"?: true; "aria-describedby"?: string }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(-1);
  const list = useId();
  const q = value.trim().toLowerCase();
  const exact = options.some((o) => o.name.toLowerCase() === q);
  const hits = open ? options.filter((o) => exact || o.name.toLowerCase().includes(q)).slice(0, 30) : [];
  const pick = (o: Option) => { onChange(o.name, o.id); setOpen(false); setAt(-1); };
  return (
    <div className="relative" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <Input {...aria} role="combobox" autoComplete="off" aria-expanded={hits.length > 0} aria-controls={list} aria-activedescendant={at >= 0 ? `${list}-${at}` : undefined} placeholder={placeholder} value={value}
        onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
        onChange={(e) => { onChange(e.target.value, options.find((o) => o.name.toLowerCase() === e.target.value.trim().toLowerCase())?.id); setOpen(true); setAt(-1); }}
        onKeyDown={(e) => {
          if (!hits.length) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setAt((at + 1) % hits.length); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setAt((at - 1 + hits.length) % hits.length); }
          else if (e.key === "Enter" && at >= 0) { e.preventDefault(); pick(hits[at]); }
          else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); }
        }} />
      {hits.length > 0 && (
        <ul id={list} role="listbox" className="absolute inset-x-0 top-full z-20 mt-1.5 max-h-60 overflow-y-auto rounded-xl border border-line bg-surface p-1 shadow-pop">
          {hits.map((o, i) => (
            <li key={o.id} id={`${list}-${i}`} role="option" aria-selected={i === at} onMouseDown={(e) => { e.preventDefault(); pick(o); }} onMouseEnter={() => setAt(i)} className={cx("flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 md:min-h-9", i === at && "bg-sunken")}>
              <span className="truncate">{o.name}</span>{o.note && <span className="shrink-0 text-xs text-ink-3">{o.note}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
