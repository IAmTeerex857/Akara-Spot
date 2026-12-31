"use client";

import { Liquid } from "liquid-gooey";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ComponentType, type ReactNode, useEffect, useState } from "react";
import { Banknote, House, LogOut, Menu, Moon, Plus, ReceiptText, Route as RouteIcon, Search, Sun, Truck, type LucideProps } from "lucide-react";
import { WhatsAppIcon } from "./whatsapp-icon";
import { signOut } from "@/app/login/actions";
import { useInstantPages } from "@/lib/instant";
import { MeContext, homeOf, isOffice, mayOpen, useMe } from "@/lib/me";
import { needsYou } from "@/lib/requests";
import { DataContext, load, start, useData, useStore } from "@/lib/store";
import { BUSINESS_TZ, formatDate, today } from "@/lib/dates";
import { statusOf } from "@/lib/calc";
import { type Me, ROLES } from "@/lib/types";
import { ActionsProvider, useActions } from "./actions";
import { CurrencyToggle } from "./currency";
import { Logo, Mark } from "./logo";
import { ALL, SETTINGS, isActive, navFor } from "./nav";
import { Button, Dialog, IconButton, Skeleton, cx, icon } from "./ui";

export function Shell({ me, children }: { me: Me; children: ReactNode }) {
  const { db, failed } = useStore();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => start(me), [me.id, me.role]);
  if (!db) return failed ? <Unreachable /> : <Loading />;
  return (
    <MeContext.Provider value={me}>
      <DataContext.Provider value={db}>
        <ActionsProvider><Frame>{children}</Frame></ActionsProvider>
      </DataContext.Provider>
    </MeContext.Provider>
  );
}

function Unreachable() {
  return (
    <main className="grid min-h-dvh place-content-center justify-items-center gap-2 px-6 text-center">
      <Logo className="mb-4 h-24 text-accent-ink" />
      <h1 className="text-2xl tracking-[-0.02em]">Could not load the records</h1>
      <p className="mb-4 text-ink-3">Check your signal, then try again</p>
      <Button variant="primary" onClick={() => void load()}>Try again</Button>
    </main>
  );
}

function Frame({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const me = useMe();
  const office = isOffice(me);
  const allowed = mayOpen(me, path);
  const { open } = useActions();
  useInstantPages(me, path);
  useEffect(() => { if (!allowed) router.replace(homeOf(me)); }, [allowed, me, router]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (office && !document.querySelector("dialog[open]")) open({ t: "command" });
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, office]);
  if (!allowed) return <Loading />;
  return (
    <div className="lg:grid lg:grid-cols-[256px_minmax(0,1fr)]">
      <a href="#main" className="fixed left-4 top-4 z-50 -translate-y-20 rounded-xl bg-iron px-4 py-3 text-on-iron focus:translate-y-0">Skip to content</a>
      <Sidebar path={path} />
      <div className="min-w-0">
        <header className={cx("mx-auto flex w-full max-w-[1440px] flex-wrap items-center gap-x-2 gap-y-2 px-4 sm:gap-x-3 pt-4 md:px-8 lg:pt-6", !office && "lg:hidden")}>
          <Link href="/" prefetch aria-label="Akara Spot, dashboard" className="mr-auto lg:hidden"><Logo className="h-12 text-accent-ink" /></Link>
          {office && <div className="contents lg:ml-auto lg:flex lg:items-center lg:gap-3"><CurrencyToggle /></div>}
          {office && <IconButton label="Search" onClick={() => open({ t: "command" })} className="rounded-full border border-line bg-surface md:size-11 md:rounded-full lg:hidden"><Search {...icon} size={18} /></IconButton>}
        </header>
        <main id="main" key={path} className={cx("page-in mx-auto w-full min-w-0 max-w-[1440px] px-4 pb-32 pt-5 md:px-8 lg:pb-10", office ? "lg:pt-3" : "lg:pt-8")}><SavedCopy />{children}</main>
      </div>
      <MobileBar path={path} />
    </div>
  );
}

/** Says so when the records on screen are the copy from last time. Quiet unless fresh ones are slow or cannot be reached. */
function SavedCopy() {
  const { fresh, failed, savedAt } = useStore();
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), 1500); return () => clearTimeout(t); }, []);
  if (fresh || !savedAt || !(slow || failed)) return null;
  const at = new Date(savedAt);
  const time = at.toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit", timeZone: BUSINESS_TZ });
  return (
    <div role="status" className="mb-4 flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl bg-warn-soft px-4 py-2 text-warn">
      <span>{failed ? "Could not get the latest records." : "Getting the latest records."} These are from {formatDate(today(at)).replace(/^[TY]/, (c) => c.toLowerCase())}, {time}</span>
      {failed && <Button size="sm" onClick={() => void load()}>Try again</Button>}
    </div>
  );
}

function NavLink({ href, label, icon: I, active, count, onClick }: { href: string; label: string; icon: ComponentType<LucideProps>; active: boolean; count?: number; onClick?: () => void }) {
  return (
    <Link href={href} prefetch onClick={onClick} aria-current={active ? "page" : undefined} className={cx("press flex h-11 items-center gap-3 rounded-xl px-3 font-medium lg:h-9", active ? "bg-iron text-on-iron" : "text-ink-2 hover:bg-line hover:text-ink")}>
      <I {...icon} size={18} />
      <span className="flex-1">{label}</span>
      {!!count && <span className={cx("fig text-xs", active ? "text-on-iron/70" : "text-ink-3")}>{count}</span>}
    </Link>
  );
}

function NavGroups({ path, onClick }: { path: string; onClick?: () => void }) {
  const { orders, requests } = useData();
  const counts: Record<string, number> = { "/orders": orders.filter((o) => statusOf(o) !== "paid").length, "/whatsapp": requests.filter(needsYou).length };
  const me = useMe();
  return (
    <>
      {navFor(me).map((g) => (
        <div key={g.group} className="grid gap-0.5">
          {g.group && <p className="mb-1 px-3 text-xs text-ink-3">{g.group}</p>}
          {g.items.map((i) => <NavLink key={i.href} {...i} active={isActive(i.href, path)} count={counts[i.href]} onClick={onClick} />)}
        </div>
      ))}
    </>
  );
}

function Sidebar({ path }: { path: string }) {
  const office = isOffice(useMe());
  const { open } = useActions();
  return (
    <aside className="sticky top-0 hidden h-dvh flex-col gap-6 overflow-y-auto px-4 pb-4 pt-6 lg:flex">
      <Link href="/" prefetch aria-label="Akara Spot, dashboard" className="w-fit rounded-lg px-3"><Logo className="h-[72px] text-accent-ink" /></Link>
      {office && <button type="button" onClick={() => open({ t: "command" })} className="press flex h-10 items-center gap-2.5 rounded-xl border border-line bg-surface px-3 text-ink-3 hover:border-line-strong">
        <Search {...icon} /><span className="flex-1 text-left">Search</span><kbd className="rounded-md bg-sunken px-1.5 font-sans text-xs">⌘K</kbd>
      </button>}
      <nav aria-label="Main" className="grid gap-6"><NavGroups path={path} /></nav>
      <div className="mt-auto grid gap-4">
        <NavLink {...SETTINGS} active={isActive(SETTINGS.href, path)} />
        <ThemeToggle />
        <Account />
      </div>
    </aside>
  );
}

function Account() {
  const me = useMe();
  return (
    <div className="flex items-center gap-3 border-t border-line pt-4">
      <Mark className="size-9 rounded-[10px]" />
      <div className="min-w-0 flex-1"><p className="truncate font-medium">{me.name}</p><p className="truncate text-xs text-ink-3" title={me.email}>{ROLES.find((r) => r.id === me.role)?.label}</p></div>
      <form action={signOut}><IconButton type="submit" label="Sign out" className="hover:bg-line"><LogOut {...icon} /></IconButton></form>
    </div>
  );
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<string>();
  useEffect(() => {
    const read = () => setTheme(document.documentElement.dataset.theme);
    read();
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const follow = () => {
      if (localStorage.getItem("akara-theme")) return;
      document.documentElement.dataset.theme = mq.matches ? "dark" : "light";
      read();
    };
    mq.addEventListener("change", follow);
    return () => mq.removeEventListener("change", follow);
  }, []);
  const pick = (t: "light" | "dark") => {
    document.documentElement.dataset.theme = t;
    const device = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    // Choosing what the device already uses goes back to following it.
    if (t === device) localStorage.removeItem("akara-theme");
    else localStorage.setItem("akara-theme", t);
    setTheme(t);
  };
  return (
    <div role="group" aria-label="Appearance" className="grid grid-cols-2 rounded-xl bg-line p-1">
      {([["light", "Light", Sun], ["dark", "Dark", Moon]] as const).map(([id, label, I]) => (
        <button key={id} type="button" aria-pressed={theme === id} onClick={() => pick(id)} className={cx("press flex h-10 items-center justify-center gap-2 rounded-lg text-[13px] font-medium lg:h-8", theme === id ? "bg-surface text-ink shadow-card" : "text-ink-3 hover:text-ink")}><I {...icon} />{label}</button>
      ))}
    </div>
  );
}

const DRIVER_TABS = [{ href: "/deliveries", label: "Runs", icon: Truck }, { href: "/drivers", label: "Routes", icon: RouteIcon }];
const OFFICE_TABS = [
  { href: "/", label: "Home", icon: House },
  { href: "/orders", label: "Orders", icon: ReceiptText },
  { href: "/deliveries", label: "Runs", icon: Truck },
];
function MobileBar({ path }: { path: string }) {
  const me = useMe();
  const TABS = isOffice(me) ? OFFICE_TABS : DRIVER_TABS;
  const [more, setMore] = useState(false);
  const inMore = !TABS.some((t) => isActive(t.href, path));
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-end justify-between px-4 pb-[max(16px,env(safe-area-inset-bottom))] md:px-8 lg:hidden">
      <nav aria-label="Main" className="pointer-events-auto flex gap-1 rounded-full border border-line bg-surface p-1.5 shadow-pop">
        {TABS.map(({ href, label, icon: I }) => {
          const on = isActive(href, path);
          return <Link key={href} href={href} prefetch aria-label={label} aria-current={on ? "page" : undefined} className={cx("press flex h-12 items-center justify-center gap-2 rounded-full font-medium", on ? "bg-accent-soft px-4 text-accent-ink" : "w-12 text-ink-2")}><I {...icon} size={20} />{on && label}</Link>;
        })}
        <button type="button" aria-label="More pages" onClick={() => setMore(true)} className={cx("press flex h-12 items-center justify-center gap-2 rounded-full font-medium", inMore ? "bg-accent-soft px-4 text-accent-ink" : "w-12 text-ink-2")}><Menu {...icon} size={20} />{inMore && "More"}</button>
      </nav>
      {path !== "/deliveries/new" && (isOffice(me) ? <SpeedDial /> : <Link href="/deliveries/new" prefetch aria-label="Log a run" className="press pointer-events-auto grid size-[60px] place-items-center rounded-full bg-accent text-white"><Plus {...icon} size={24} /></Link>)}
      {more && (
        <Dialog title="Akara Spot" onClose={() => setMore(false)} className="pointer-events-auto">
          {(close) => (
            <div className="grid gap-5">
              <nav aria-label="All pages" className="grid gap-4"><NavGroups path={path} onClick={close} /><NavLink {...SETTINGS} active={isActive(SETTINGS.href, path)} onClick={close} /></nav>
              <ThemeToggle />
              <Account />
            </div>
          )}
        </Dialog>
      )}
    </div>
  );
}

/** One button that splits into the four things staff add in the field. */
function SpeedDial() {
  const [on, setOn] = useState(false);
  const { open } = useActions();
  const router = useRouter();
  const go = (f: () => void) => () => { setOn(false); f(); };
  const items = [
    { label: "New order", icon: ReceiptText, run: () => open({ t: "order" }) },
    { label: "Paste WhatsApp", icon: WhatsAppIcon, run: () => open({ t: "quick" }) },
    { label: "Log a run", icon: Truck, run: () => router.push("/deliveries/new") },
    { label: "Add expense", icon: Banknote, run: () => open({ t: "expense" }) },
  ];
  useEffect(() => {
    if (!on) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOn(false);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [on]);
  return (
    <>
      <div aria-hidden onClick={() => setOn(false)} className={cx("fixed inset-0 -z-10 bg-[rgb(24_14_10/0.42)] transition-opacity duration-200", on ? "pointer-events-auto opacity-100" : "opacity-0")} />
      <div className="relative size-[60px]">
        <Liquid fill="var(--accent)" blur={7} contrast={20} className="!absolute bottom-0 right-0 h-[330px] w-[60px]" style={{ pointerEvents: "none" }}>
          {items.map((it, i) => (
            <Liquid.Item key={it.label} x={0} y={on ? -(66 * (i + 1)) : 0} transition="bouncy" delay={i * 25} style={{ position: "absolute", bottom: 4, right: 4 }}>
              <button type="button" tabIndex={on ? 0 : -1} aria-hidden={!on} aria-label={it.label} onClick={go(it.run)} className={cx("grid size-[52px] place-items-center rounded-full text-white", on && "pointer-events-auto")}>
                <it.icon {...icon} size={20} className={cx("transition-opacity duration-150", on ? "opacity-100" : "opacity-0")} />
              </button>
            </Liquid.Item>
          ))}
          <Liquid.Item style={{ position: "absolute", bottom: 0, right: 0 }}>
            <button type="button" aria-label={on ? "Close menu" : "Add"} aria-expanded={on} onClick={() => setOn(!on)} className="pointer-events-auto grid size-[60px] place-items-center rounded-full text-white">
              <Plus {...icon} size={24} className={cx("transition-transform duration-250 ease-out", on && "rotate-45")} />
            </button>
          </Liquid.Item>
        </Liquid>
        {items.map((it, i) => (
          <button key={it.label} type="button" tabIndex={-1} aria-hidden onClick={go(it.run)} style={{ bottom: 66 * (i + 1) + 10, transitionDelay: on ? `${80 + i * 25}ms` : "0ms" }}
            className={cx("absolute right-[68px] h-10 whitespace-nowrap rounded-xl bg-surface px-3.5 font-medium shadow-pop transition-opacity duration-150", on ? "pointer-events-auto opacity-100" : "opacity-0")}>{it.label}</button>
        ))}
      </div>
    </>
  );
}

function Loading() {
  return (
    <div role="status" aria-label="Loading" className="lg:grid lg:grid-cols-[256px_minmax(0,1fr)]">
      <div className="hidden h-dvh flex-col gap-3 px-4 pt-6 lg:flex">
        <Logo className="mb-3 h-[72px] w-fit px-3 text-accent-ink" />
        <Skeleton className="mb-3 h-10" />
        {ALL.map((i) => <Skeleton key={i.href} className="h-9" />)}
      </div>
      <div className="grid gap-4 px-4 pt-20 md:px-8 lg:pt-8">
        <Skeleton className="mb-4 h-12 w-56" />
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-36 rounded-[20px]" />)}</div>
        <Skeleton className="h-80 rounded-[20px]" />
      </div>
    </div>
  );
}
