"use client";

import { type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, useCallback, useEffect, useId, useRef, useState } from "react";
import { useMe } from "@/lib/me";
import { ChevronDown, ChevronLeft, ChevronRight, Minus, Plus, Search, X } from "lucide-react";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
export const icon = { size: 16, strokeWidth: 1.6, "aria-hidden": true } as const;

/* Buttons */
const VARIANT = {
  primary: "bg-accent text-white hover:bg-accent-hover",
  dark: "bg-iron text-on-iron hover:bg-iron-hover",
  outline: "bg-surface text-ink border border-line-strong hover:bg-sunken",
  ghost: "text-ink-2 hover:bg-sunken hover:text-ink",
  danger: "bg-bad-soft text-bad hover:bg-bad hover:text-surface",
};
export function Button({ variant = "outline", size = "md", className, type = "button", ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof VARIANT; size?: "md" | "lg" | "sm" }) {
  return (
    <button
      type={type}
      className={cx(
        "press inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl font-medium disabled:opacity-50",
        size === "lg" ? "h-12 px-5 text-[15px]" : size === "sm" ? "h-11 px-3 text-[13px] md:h-8 md:rounded-lg" : "h-11 px-4 text-sm md:h-10",
        VARIANT[variant],
        className,
      )}
      {...p}
    />
  );
}
export function IconButton({ label, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" aria-label={label} title={label} className={cx("press grid size-11 shrink-0 place-items-center rounded-xl text-ink-2 hover:bg-sunken hover:text-ink md:size-9 md:rounded-lg", className)} {...p} />
  );
}

/** A bin whose lid lifts on hover, before the confirmation opens. Only the owner can delete, except orders, which office staff can too. */
export function DeleteButton({ label, onClick, className, staff }: { label: string; onClick: () => void; className?: string; staff?: boolean }) {
  const { role } = useMe();
  if (role !== "owner" && !(staff && role === "staff")) return null;
  return (
    <IconButton label={label} onClick={onClick} className={cx("group/bin hover:bg-bad-soft hover:text-bad", className)}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path className="origin-[4px_7px] transition-transform duration-200 ease-out group-hover/bin:-translate-y-0.5 group-hover/bin:-rotate-12" d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
        <path d="M19 6v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6M10 11v6M14 11v6" />
      </svg>
    </IconButton>
  );
}

/* Surfaces */
export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cx("min-w-0 rounded-[20px] border border-line bg-surface shadow-card", className)}>{children}</section>;
}
export function CardHead({ title, note, children, className }: { title: string; note?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cx("flex flex-wrap items-start justify-between gap-3 p-5 pb-4 md:px-6", className)}>
      <div className="min-w-0">
        <h2 className="text-base leading-6">{title}</h2>
        {note && <p className="text-[13px] text-ink-3">{note}</p>}
      </div>
      {children}
    </div>
  );
}
export function PageHeader({ title, note, children }: { title: string; note?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[32px] leading-10 tracking-[-0.03em] md:text-[40px] md:leading-[48px]">{title}</h1>
        {note && <p className="mt-1 text-ink-3">{note}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}
export function Stat({ label, value, note, className }: { label: string; value: ReactNode; note?: ReactNode; className?: string }) {
  return (
    <div className={cx("min-w-0 p-5 md:px-6", className)}>
      <p className="text-[13px] text-ink-3">{label}</p>
      <p className="fig mt-2 text-2xl leading-8 tracking-[-0.03em] md:text-[32px] md:leading-10">{value}</p>
      {note && <p className="mt-1 text-[13px] text-ink-3">{note}</p>}
    </div>
  );
}
const TONE = { good: "bg-good-soft text-good", warn: "bg-warn-soft text-warn", bad: "bg-bad-soft text-bad", plain: "bg-sunken text-ink-2", accent: "bg-accent-soft text-accent-ink", pre: "bg-pre-soft text-pre" };
export const Badge = ({ tone = "plain", children }: { tone?: keyof typeof TONE; children: ReactNode }) => (
  <span className={cx("inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-xs font-medium", TONE[tone])}>{children}</span>
);
export const Dot = ({ color }: { color: string }) => <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: color }} />;

export function EmptyState({ title, note, children }: { title: string; note?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-1 px-6 py-14 text-center">
      <Arcs className="mb-3 h-10 w-20 text-line-strong" />
      <p className="font-medium">{title}</p>
      {note && <p className="max-w-sm text-ink-3">{note}</p>}
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}
/** The arcs printed on the Akara Spot box. */
export function Arcs({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 100" className={className} fill="none" stroke="currentColor" strokeWidth="13" aria-hidden>
      {[93, 67, 41, 15].map((r) => <path key={r} d={`M${100 - r} 100a${r} ${r} 0 0 1 ${r * 2} 0`} />)}
    </svg>
  );
}

/* Numbers that roll digit by digit when they change */
export function Rolling({ text }: { text: string }) {
  const chars = [...text];
  return (
    <span className="inline-flex whitespace-nowrap">
      <span className="sr-only">{text}</span>
      {chars.map((c, i) => {
        const key = chars.length - i;
        return /\d/.test(c) ? (
          <span key={key} aria-hidden className="inline-block h-[1.2em] overflow-hidden leading-[1.2em]">
            <span className="block transition-transform duration-500 ease-out" style={{ transform: `translateY(${-10 * +c}%)` }}>
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => <span key={d} className="block h-[1.2em]">{d}</span>)}
            </span>
          </span>
        ) : (
          <span key={key} aria-hidden className={cx("h-[1.2em] leading-[1.2em]", /[₺$£₦]/.test(c) && "mr-[0.06em]")}>{c}</span>
        );
      })}
    </span>
  );
}

/* Fields */
const FIELD = "h-11 w-full min-w-0 rounded-xl border border-line-strong bg-surface px-3 text-base text-ink placeholder:text-ink-3 hover:border-ink-3 focus:border-accent-ink focus:outline-2 focus:outline-offset-0 focus:outline-accent-ink/25 aria-invalid:border-bad md:text-sm transition-colors";
export function Field({ label, error, hint, optional, children }: { label: string; error?: string; hint?: string; optional?: boolean; children: (p: { id: string; "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode }) {
  const id = useId();
  const d = `${id}-d`;
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 flex justify-between text-[13px] font-medium">
        {label}
        {optional && <span className="font-normal text-ink-3">Optional</span>}
      </label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": error || hint ? d : undefined })}
      {(error || hint) && <p id={d} role={error ? "alert" : undefined} className={cx("mt-1.5 text-[13px]", error ? "text-bad" : "text-ink-3")}>{error ?? hint}</p>}
    </div>
  );
}
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => <input className={cx(FIELD, className)} {...p} />;
export function Select({ className, children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className="relative block min-w-0">
      <select className={cx(FIELD, "appearance-none truncate pr-9", className)} {...p}>{children}</select>
      <ChevronDown {...icon} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-3" />
    </span>
  );
}
export function SearchInput({ value, onChange, label, className }: { value: string; onChange: (v: string) => void; label: string; className?: string }) {
  return (
    <span className={cx("relative block", className)}>
      <Search {...icon} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
      <input type="search" aria-label={label} placeholder={label} value={value} onChange={(e) => onChange(e.target.value)} className={cx(FIELD, "pl-9 md:h-10")} />
    </span>
  );
}
/** Whole lira. Digits only, shown with separators. */
export function MoneyInput({ value, onChange, className, ...p }: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & { value: number; onChange: (n: number) => void }) {
  return (
    <span className="relative block min-w-0">
      <span aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3">₺</span>
      <input inputMode="numeric" value={value ? value.toLocaleString("en-NG") : ""} placeholder="0" onChange={(e) => onChange(Math.min(999_999_999, Number(e.target.value.replace(/\D/g, ""))))} className={cx(FIELD, "fig pl-7", className)} {...p} />
    </span>
  );
}
export function QtyInput({ value, onChange, label, stepper = true, className }: { value: number; onChange: (n: number) => void; label: string; stepper?: boolean; className?: string }) {
  const set = (n: number) => onChange(Math.max(0, Math.min(9999, n)));
  const input = (
    <input inputMode="numeric" aria-label={label} value={value || ""} placeholder="0" onFocus={(e) => e.target.select()} onChange={(e) => set(Number(e.target.value.replace(/\D/g, "")))}
      className={cx("fig h-11 w-full min-w-0 bg-transparent text-center text-base placeholder:text-ink-3 focus:outline-none", !stepper && "rounded-lg border border-line-strong bg-surface focus:border-accent-ink")} />
  );
  if (!stepper) return input;
  return (
    <div className={cx("grid w-[132px] grid-cols-[44px_1fr_44px] items-center rounded-xl border border-line-strong bg-surface focus-within:border-accent-ink", className)}>
      <button type="button" aria-label={`One fewer ${label}`} disabled={!value} onClick={() => set(value - 1)} className="press grid h-11 place-items-center rounded-l-xl text-ink-2 hover:text-ink disabled:opacity-35"><Minus {...icon} /></button>
      {input}
      <button type="button" aria-label={`One more ${label}`} onClick={() => set(value + 1)} className="press grid h-11 place-items-center rounded-r-xl text-ink-2 hover:text-ink"><Plus {...icon} /></button>
    </div>
  );
}
export function Segmented<T extends string>({ value, onChange, options, label, className, full }: { value: T; onChange: (v: T) => void; options: { id: T; label: string; count?: number }[]; label: string; className?: string; full?: boolean }) {
  const i = Math.max(0, options.findIndex((o) => o.id === value));
  return (
    <div role="group" aria-label={label} className={cx("relative grid auto-cols-fr grid-flow-col rounded-xl bg-sunken p-1", full ? "w-full" : "w-full sm:w-auto", className)}>
      <span aria-hidden className="absolute inset-y-1 left-1 rounded-lg border border-line bg-surface shadow-card transition-transform duration-250 ease-out" style={{ width: `calc((100% - 8px) / ${options.length})`, transform: `translateX(${i * 100}%)` }} />
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)} className={cx("relative h-10 whitespace-nowrap rounded-lg px-2 text-[13px] font-medium transition-colors sm:px-4 md:h-8", o.id === value ? "text-ink" : "text-ink-3 hover:text-ink")}>
          {o.label}
          {o.count !== undefined && <span className="fig ml-1.5 text-ink-3">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

/* Paging */
export const PAGE = 10;
export function usePage<T>(list: T[], size = PAGE) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(list.length / size));
  const p = Math.min(page, pages - 1);
  return { rows: list.slice(p * size, (p + 1) * size), page: p, pages, setPage, total: list.length, size };
}
export function Pager({ page, pages, setPage, total, size }: { page: number; pages: number; setPage: (n: number) => void; total: number; size: number }) {
  if (pages < 2) return null;
  return (
    <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3 md:px-6">
      <p className="fig text-[13px] text-ink-3">{page * size + 1} to {Math.min(total, (page + 1) * size)} of {total}</p>
      <div className="flex items-center gap-1">
        <IconButton label="Newer page" disabled={page === 0} onClick={() => setPage(page - 1)} className="disabled:opacity-35"><ChevronLeft {...icon} /></IconButton>
        <span className="fig px-1 text-[13px] text-ink-2">Page {page + 1} of {pages}</span>
        <IconButton label="Older page" disabled={page === pages - 1} onClick={() => setPage(page + 1)} className="disabled:opacity-35"><ChevronRight {...icon} /></IconButton>
      </div>
    </div>
  );
}

/* Dialogs */
export function Dialog({ title, note, onClose, children, footer, kind = "panel", dirty, className }: { title: string; note?: ReactNode; onClose: () => void; children: (close: () => void) => ReactNode; footer?: (close: () => void) => ReactNode; kind?: "panel" | "card"; dirty?: boolean; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [asking, setAsking] = useState(false);
  const cb = useRef(onClose);
  cb.current = onClose;
  const id = useId();
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    const root = document.documentElement;
    root.style.overflow = "hidden";
    return () => {
      if (!document.querySelector("dialog[open]")) root.style.overflow = "";
    };
  }, []);
  const close = useCallback(() => {
    const d = ref.current;
    if (!d || d.dataset.closing) return;
    d.dataset.closing = "1";
    setTimeout(() => {
      d.close();
      if (!document.querySelector("dialog[open]")) document.documentElement.style.overflow = "";
      cb.current();
    }, 140);
  }, []);
  const leave = () => (dirty ? setAsking(true) : close());
  return (
    <dialog
      ref={ref}
      data-kind={kind}
      aria-labelledby={id}
      onCancel={(e) => { e.preventDefault(); leave(); }}
      onMouseDown={(e) => e.target === ref.current && leave()}
      className={cx(
        "fixed m-0 flex-col overflow-hidden border border-line bg-surface p-0 text-ink shadow-pop outline-none open:flex",
        kind === "panel"
          ? "inset-x-0 bottom-0 top-auto h-auto max-h-[92dvh] w-full max-w-none rounded-t-3xl md:inset-y-4 md:left-auto md:right-4 md:h-[calc(100dvh-32px)] md:max-h-none md:w-[480px] md:rounded-3xl"
          : "inset-x-4 bottom-auto top-[18dvh] mx-auto h-auto max-h-[76dvh] w-auto max-w-[420px] rounded-3xl",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-4 p-5 pb-4 md:px-6 md:pt-6">
        <div className="min-w-0">
          <h2 id={id} className="text-xl leading-7 tracking-[-0.02em]">{title}</h2>
          {note && <div className="mt-0.5 text-ink-3">{note}</div>}
        </div>
        <IconButton label="Close" onClick={leave} className="-mr-2 -mt-1"><X {...icon} size={18} /></IconButton>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 md:px-6">{children(close)}</div>
      {asking ? (
        <div role="alertdialog" aria-label="Unsaved changes" className="flex items-center justify-between gap-3 border-t border-line bg-sunken p-4 pb-[max(16px,env(safe-area-inset-bottom))] md:px-6">
          <p className="font-medium">Leave without saving?</p>
          <div className="flex gap-2"><Button autoFocus onClick={() => setAsking(false)}>Keep editing</Button><Button variant="danger" onClick={close}>Discard</Button></div>
        </div>
      ) : (
        footer && <div className="border-t border-line p-4 pb-[max(16px,env(safe-area-inset-bottom))] md:px-6">{footer(close)}</div>
      )}
    </dialog>
  );
}

/** Runs a save, keeps the button busy meanwhile, and holds on to the message if it fails. */
export function useSave() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const lock = useRef(false);
  const run = async (work: () => Promise<void>): Promise<boolean> => {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    setProblem(undefined);
    try {
      await work();
      return true;
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "That did not save. Try again");
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return { busy, problem, run };
}
export const Problem = ({ children, className }: { children?: string; className?: string }) => (children ? <p role="alert" className={cx("rounded-xl bg-bad-soft px-3 py-2.5 text-bad", className)}>{children}</p> : null);

export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden className={cx("skeleton rounded-xl", className)} />;
export function Avatar({ name }: { name: string }) {
  return <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-medium text-accent-ink">{name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("")}</span>;
}
