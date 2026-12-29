"use client";

import Link from "next/link";
import { useActionState } from "react";
import { InlineLoader } from "generative-loaders";
import { Button, Field, Input } from "@/components/ui";
import { type ForgotState, askForLink } from "./actions";

export function ForgotForm() {
  const [state, action, pending] = useActionState<ForgotState, FormData>(askForLink, {});
  const back = <Link href="/login" className="press flex h-11 items-center justify-center rounded-lg font-medium text-accent-ink hover:underline">Back to sign in</Link>;
  if (state.sent) return (
    <div className="grid gap-5">
      <p role="status" className="rounded-xl bg-good-soft px-3 py-2.5 text-good">If {state.email} has a login, a link is on its way. It can take a minute, so check spam too</p>
      {back}
    </div>
  );
  return (
    <form action={action} className="grid gap-5">
      <Field label="Email">{(p) => <Input {...p} name="email" type="email" autoComplete="username" required defaultValue={state.email} className="h-12 md:h-12" />}</Field>
      {state.error && <p role="alert" className="rounded-xl bg-bad-soft px-3 py-2.5 text-bad">{state.error}</p>}
      <Button type="submit" variant="primary" size="lg" disabled={pending} className="w-full">{pending ? <><InlineLoader variant="signal" size={16} color="#ffffff" /> Sending</> : "Email me a link"}</Button>
      {back}
    </form>
  );
}
