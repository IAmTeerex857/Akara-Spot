"use client";

import { useState } from "react";
import { CloudOff } from "lucide-react";
import { count } from "@/lib/calc";
import { formatDate } from "@/lib/dates";
import { useQueue } from "@/lib/queue";
import { dropRun, syncRuns } from "@/lib/store";
import { Button, Card, icon } from "./ui";

/** Runs kept on this phone because there was no signal, or because the database refused them. */
export function WaitingRuns() {
  const list = useQueue();
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState("");
  if (!list.length) return null;
  const stuck = list.filter((r) => r.problem);
  const waiting = list.length - stuck.length;
  return (
    <Card className="mb-4 bg-warn-soft px-5 py-4 md:px-6">
      {waiting > 0 && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-3"><CloudOff {...icon} size={18} className="shrink-0 text-warn" /><span><span className="font-medium">{count(waiting, "run")} kept on this phone.</span> It sends by itself when there is signal. Don&rsquo;t sign out before then</span></p>
          <Button size="sm" disabled={busy} onClick={async () => { setBusy(true); await syncRuns(); setBusy(false); }}>{busy ? "Sending" : "Try now"}</Button>
        </div>
      )}
      {stuck.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-1">
          <p><span className="font-medium">{r.route}, {formatDate(r.date)}</span> was not accepted: {r.problem}</p>
          <Button size="sm" variant="danger" onClick={() => (sure === r.id ? dropRun(r.id) : setSure(r.id))}>{sure === r.id ? "Remove for good" : "Remove"}</Button>
        </div>
      ))}
    </Card>
  );
}
