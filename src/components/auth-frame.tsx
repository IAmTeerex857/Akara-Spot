import type { ReactNode } from "react";
import { ForgetRecords } from "./forget-records";
import { Logo } from "./logo";
import { Arcs } from "./ui";

/** The frame around signing in and choosing a password. */
export function AuthFrame({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh grid-rows-[auto_1fr] bg-surface md:grid-cols-2 md:grid-rows-1">
      <ForgetRecords />
      <div className="relative flex h-60 items-center justify-center overflow-hidden bg-rust text-[#f7e9de] md:order-2 md:m-4 md:h-auto md:rounded-3xl">
        <Arcs className="absolute -bottom-px -left-28 w-80 text-[#a63f1f] md:-left-56 md:w-[640px]" />
        <Arcs className="absolute -right-28 -top-px w-80 rotate-180 text-[#a63f1f] md:-right-56 md:w-[640px]" />
        <Logo className="relative w-36 md:w-64" />
      </div>
      <div className="flex items-start justify-center px-6 py-10 md:items-center">
        <div className="w-full max-w-[360px]">
          <h1 className="text-[32px] leading-10 tracking-[-0.03em]">{title}</h1>
          <p className="mb-8 mt-1 text-ink-3">{note}</p>
          {children}
        </div>
      </div>
    </main>
  );
}
