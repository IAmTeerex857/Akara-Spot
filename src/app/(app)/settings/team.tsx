"use client";

import { useCallback, useEffect, useState } from "react";
import { KeyRound, Mail, Pencil, Plus } from "lucide-react";
import { useActions } from "@/components/actions";
import { Avatar, Badge, Button, Card, CardHead, Dialog, Field, IconButton, Input, Problem, Select, Skeleton, icon, useSave } from "@/components/ui";
import { byName } from "@/lib/calc";
import { useMe } from "@/lib/me";
import { load, setStaffMoney, useData } from "@/lib/store";
import { ROLES, type Role } from "@/lib/types";
import { Tick } from "@/components/forms";
import { type Member, type Result, addMember, emailMemberLink, listMembers, resetMemberPassword, updateMember } from "./actions";

/** Easy to read out over the phone: no lookalike letters. */
const makePassword = () => {
  const a = "abcdefghjkmnpqrstuvwxyz23456789";
  const r = [...crypto.getRandomValues(new Uint32Array(12))].map((n) => a[n % a.length]).join("");
  return `${r.slice(0, 4)}-${r.slice(4, 8)}-${r.slice(8)}`;
};
const must = async (p: Promise<Result>) => { const r = await p.catch(() => ({ ok: false as const, error: "No connection. Check your signal, then try again" })); if (!r.ok) throw new Error(r.error); };

export function Team() {
  const me = useMe();
  const { staffSeeFinancials } = useData();
  const { toast } = useActions();
  const [team, setTeam] = useState<Member[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [edit, setEdit] = useState<Member | "new" | null>(null);
  const [reset, setReset] = useState<{ rec: Member; problem?: string } | null>(null);
  const money = useSave();
  const read = useCallback(() => { setFailed(false); listMembers().then(setTeam, () => setFailed(true)); }, []);
  useEffect(read, [read]);
  return (
    <Card>
      <CardHead title="Team" note="Each person signs in with their own email"><Button size="sm" onClick={() => setEdit("new")}><Plus {...icon} />Add person</Button></CardHead>
      <ul className="divide-y divide-line border-y border-line">
        {failed && <li className="flex items-center justify-between gap-3 px-5 py-4 md:px-6">Could not load the team<Button size="sm" onClick={read}>Try again</Button></li>}
        {!team && !failed && <li className="px-5 py-3 md:px-6"><Skeleton className="h-10" /></li>}
        {team?.map((m) => (
          <li key={m.id} className="flex items-center gap-3 py-3 pl-5 pr-2 md:pl-6 md:pr-4">
            <Avatar name={m.name} />
            <div className="min-w-0 flex-1"><p className="truncate font-medium">{m.name}{m.id === me.id && <span className="font-normal text-ink-3"> (you)</span>}</p><p className="truncate text-[13px] text-ink-3">{m.email}</p></div>
            <Badge tone={m.active ? "plain" : "bad"}>{m.active ? ROLES.find((r) => r.id === m.role)?.label : "Switched off"}</Badge>
            <span className="flex">{m.id !== me.id && <IconButton label={`New password for ${m.name}`} onClick={() => setReset({ rec: m })}><KeyRound {...icon} /></IconButton>}<IconButton label={`Edit ${m.name}`} onClick={() => setEdit(m)}><Pencil {...icon} /></IconButton></span>
          </li>
        ))}
      </ul>
      <label className="flex items-center gap-3 px-5 py-4 md:px-6">
        <Tick on={staffSeeFinancials} label="Office staff see financials" onChange={() => { if (!money.busy) void money.run(() => setStaffMoney(!staffSeeFinancials)).then((ok) => ok && toast(staffSeeFinancials ? "Office staff no longer see financials" : "Office staff now see financials")); }} />
        <span><span className="block font-medium">Office staff see financials</span><span className="block text-[13px] text-ink-3">Sales, money received, all expenses and net profit. Drivers never see them</span></span>
      </label>
      {money.problem && <Problem className="mx-5 mb-4 md:mx-6">{money.problem}</Problem>}
      {edit && <MemberForm key={edit === "new" ? "new" : edit.id} rec={edit === "new" ? undefined : edit} onClose={() => setEdit(null)} onSaved={(notEmailed) => { read(); void load(); if (notEmailed) setReset({ rec: notEmailed, problem: "The login was made, but the email did not go. Send it again, or set a password yourself below" }); }} />}
      {reset && <ResetForm {...reset} onClose={() => setReset(null)} />}
    </Card>
  );
}

function MemberForm({ rec, onClose, onSaved }: { rec?: Member; onClose: () => void; onSaved: (notEmailed?: Member) => void }) {
  const { drivers } = useData();
  const me = useMe();
  const { toast } = useActions();
  const { busy, problem, run } = useSave();
  const [v, setV] = useState({ name: rec?.name ?? "", email: rec?.email ?? "", role: rec?.role ?? ("staff" as Role), driverId: rec?.driverId ?? "new", active: rec?.active ?? true });
  const [dirty, setDirty] = useState(false);
  const set = (p: Partial<typeof v>) => { setV((x) => ({ ...x, ...p })); setDirty(true); };
  const self = rec?.id === me.id;
  const save = async (close: () => void) => {
    let failed: Member | undefined;
    const ok = await run(async () => {
      if (rec) return must(updateMember(rec.id, v));
      const r = await addMember(v).catch(() => ({ ok: false as const, error: "No connection. Check your signal, then try again" }));
      if (!r.ok) throw new Error(r.error);
      if (!r.emailed) failed = { id: r.id, name: v.name.trim(), email: v.email.trim().toLowerCase(), role: v.role, active: true };
    });
    if (!ok) return;
    if (!failed) toast(rec ? "Login updated" : `Added, and emailed ${v.name.trim()} a link`);
    close();
    onSaved(failed);
  };
  return (
    <Dialog title={rec ? `Edit ${rec.name}` : "Add person"} dirty={dirty} onClose={onClose} footer={(close) => <><Problem className="mb-3">{problem}</Problem><Button variant="primary" size="lg" className="w-full" disabled={busy} onClick={() => save(close)}>{busy ? "Saving" : rec ? "Save" : "Add and email them"}</Button></>}>
      {(close) => (
        <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); void save(close); }}>
          <Field label="Name">{(p) => <Input {...p} autoFocus value={v.name} onChange={(e) => set({ name: e.target.value })} />}</Field>
          {!rec && <Field label="Email" hint="We send a link here so they can choose their own password">{(p) => <Input {...p} type="email" autoComplete="off" value={v.email} onChange={(e) => set({ email: e.target.value })} />}</Field>}
          {!self && (
            <fieldset>
              <legend className="mb-1.5 text-[13px] font-medium">Role</legend>
              <div className="divide-y divide-line rounded-2xl border border-line">
                {ROLES.map((r) => <label key={r.id} className="flex items-center gap-3 p-3"><input type="radio" name="role" checked={v.role === r.id} onChange={() => set({ role: r.id })} className="size-5 shrink-0 accent-[var(--accent)]" /><span><span className="block font-medium">{r.label}</span><span className="block text-[13px] text-ink-3">{r.note}</span></span></label>)}
              </div>
            </fieldset>
          )}
          {v.role === "driver" && <Field label="Driver record" hint="Links this login to their routes and runs">{(p) => <Select {...p} value={v.driverId} onChange={(e) => set({ driverId: e.target.value })}><option value="new">Add a new driver with this name</option>{byName(drivers).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>}</Field>}
          {rec && !self && <label className="flex items-center gap-3"><Tick on={v.active} label="Can sign in" onChange={() => set({ active: !v.active })} /><span><span className="block font-medium">Can sign in</span><span className="block text-[13px] text-ink-3">Switching this off cuts access straight away and keeps their records</span></span></label>}
          <button type="submit" hidden />
        </form>
      )}
    </Dialog>
  );
}

function PasswordField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Field label="New password" hint="Pass this to them yourself. They can change it in Settings">
      {(p) => <span className="flex gap-2"><Input {...p} autoComplete="off" spellCheck={false} value={value} onChange={(e) => onChange(e.target.value)} /><Button className="md:h-11" onClick={() => onChange(makePassword())}>New one</Button></span>}
    </Field>
  );
}

function ResetForm({ rec, problem: first, onClose }: { rec: Member; problem?: string; onClose: () => void }) {
  const { toast } = useActions();
  const { busy, problem, run } = useSave();
  const [password, setPassword] = useState("");
  // Shown until they try again.
  const [note, setNote] = useState(first);
  useEffect(() => setPassword(makePassword()), []);
  const act = async (work: () => Promise<Result>, done: string, close: () => void) => {
    setNote(undefined);
    if (await run(() => must(work()))) { toast(done); close(); }
  };
  return (
    <Dialog title={`New password for ${rec.name}`} onClose={onClose}>
      {(close) => (
        <div className="grid gap-6">
          <Problem>{problem ?? note}</Problem>
          <section>
            <p className="mb-3 text-ink-2">Email a link to {rec.email} so they can choose their own. It works once, for 24 hours</p>
            <Button variant="primary" size="lg" className="w-full" disabled={busy} onClick={() => act(() => emailMemberLink(rec.id), `Link sent to ${rec.name}`, close)}><Mail {...icon} />{busy ? "Working" : "Email them a link"}</Button>
          </section>
          <section className="grid gap-3 border-t border-line pt-6">
            <h3 className="text-base">They cannot get the email</h3>
            <PasswordField value={password} onChange={setPassword} />
            <Button className="w-full" disabled={busy} onClick={() => act(() => resetMemberPassword(rec.id, password), `Password changed for ${rec.name}`, close)}>Set this password</Button>
          </section>
        </div>
      )}
    </Dialog>
  );
}
