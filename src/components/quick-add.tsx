"use client";

import { BorderBeam } from "border-beam";
import { InlineLoader } from "generative-loaders";
import { MetalFx } from "metal-fx";
import { useEffect, useRef, useState } from "react";
import { ArrowUp } from "lucide-react";
import { readMessage } from "@/app/(app)/read-message";
import { matchParty, parseMessage } from "@/lib/parse";
import { useData } from "@/lib/store";
import { useActions } from "./actions";
import { Dialog, icon } from "./ui";

const EXAMPLE = "2 bread and 5 fish rolls, I'm Amaka";

export function QuickAdd({ onClose }: { onClose: () => void }) {
  const { customers, markets } = useData();
  const { open } = useActions();
  const [text, setText] = useState("");
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string>();
  const shown = useRef(true);
  useEffect(() => { shown.current = true; return () => { shown.current = false; }; }, []);
  const theme = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
  const read = async () => {
    if (reading) return;
    if (!text.trim()) return setError("Paste a message first");
    if (text.length > 4000) return setError("That is too long. Paste one order at a time");
    setReading(true);
    const known = { customers, markets };
    // No signal, or the AI is down: read it on this device instead.
    const r = await readMessage(text).catch(() => null);
    // Closed while it was reading, so nothing should pop up.
    if (!shown.current) return;
    open({ t: "order", from: { ...(r ? { ...r, ...matchParty(r.party, r.channel, known) } : { ...parseMessage(text, known), simple: true }), message: text.trim() } });
  };
  return (
    <Dialog title="Add from WhatsApp" note="Paste the customer's message. You check the order before it is saved" onClose={onClose} dirty={Boolean(text) && !reading}>
      {() => (
        <div className="grid gap-4 pt-1">
          <BorderBeam size="md" colorVariant="sunset" theme={theme} active={reading} borderRadius={20}>
            <div className="rounded-[20px] border border-line-strong bg-surface p-4 focus-within:border-accent-ink">
              <textarea autoFocus aria-label="WhatsApp message" aria-invalid={error ? true : undefined} rows={6} value={text} readOnly={reading} placeholder={EXAMPLE} onChange={(e) => { setText(e.target.value); setError(undefined); }}
                onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter") read(); }} className="w-full resize-none bg-transparent text-base leading-6 outline-none placeholder:text-ink-3 md:text-[15px]" />
              <div className="mt-2 flex h-12 items-center justify-between">
                {reading ? <span role="status" className="flex items-center gap-2 text-ink-2"><InlineLoader variant="signal" size={18} color="var(--accent-ink)" />Reading the message</span>
                  : text ? <span /> : <button type="button" onClick={() => { setText(EXAMPLE); setError(undefined); }} className="press h-11 rounded-lg text-accent-ink hover:underline md:h-9">Use an example</button>}
                <MetalFx variant="circle" preset="gold" theme={theme} strength={0.8} disableGlow paused={!text}>
                  <button type="button" aria-label="Read message" aria-disabled={reading} onClick={read} className="grid size-11 place-items-center rounded-full bg-surface text-ink"><ArrowUp {...icon} size={20} /></button>
                </MetalFx>
              </div>
            </div>
          </BorderBeam>
          {error && <p role="alert" className="text-[13px] text-bad">{error}</p>}
        </div>
      )}
    </Dialog>
  );
}
