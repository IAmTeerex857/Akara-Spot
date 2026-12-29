"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { InlineLoader } from "generative-loaders";
import { Button, Field, IconButton, Input, icon } from "@/components/ui";
import { type LoginState, signIn } from "./actions";

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(signIn, {});
  const [show, setShow] = useState(false);
  return (
    <form action={action} className="grid gap-5">
      <Field label="Email">{(p) => <Input {...p} name="email" type="email" autoComplete="username" required defaultValue={state.email} key={state.email} className="h-12 md:h-12" />}</Field>
      <Field label="Password">
        {(p) => (
          <span className="relative block">
            <Input {...p} name="password" type={show ? "text" : "password"} autoComplete="current-password" required className="h-12 pr-12 md:h-12" />
            <IconButton label={show ? "Hide password" : "Show password"} onClick={() => setShow(!show)} className="absolute right-1 top-1/2 -translate-y-1/2">{show ? <EyeOff {...icon} /> : <Eye {...icon} />}</IconButton>
          </span>
        )}
      </Field>
      {state.error && <p role="alert" className="rounded-xl bg-bad-soft px-3 py-2.5 text-bad">{state.error}</p>}
      <Button type="submit" variant="primary" size="lg" disabled={pending} className="w-full">
        {pending ? <><InlineLoader variant="signal" size={16} color="#ffffff" /> Signing in</> : "Sign in"}
      </Button>
      <Link href="/forgot" className="press flex h-11 items-center justify-center rounded-lg font-medium text-accent-ink hover:underline">Forgot password</Link>
    </form>
  );
}
