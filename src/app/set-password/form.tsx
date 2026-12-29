"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { InlineLoader } from "generative-loaders";
import { Button, Field, IconButton, Input, icon } from "@/components/ui";
import { type SetState, setPassword } from "./actions";

export function SetPasswordForm() {
  const [state, action, pending] = useActionState<SetState, FormData>(setPassword, {});
  const [show, setShow] = useState(false);
  const [value, setValue] = useState("");
  // Opening the page uses nothing up, so an email app that peeks at links cannot spoil this one.
  const [token, setToken] = useState<string>();
  useEffect(() => {
    setToken(window.location.hash.slice(1));
    // A newer link opened in the same tab only changes the part after the #, so start again with it.
    const again = () => window.location.reload();
    window.addEventListener("hashchange", again);
    return () => window.removeEventListener("hashchange", again);
  }, []);
  if (state.expired || token === "") return (
    <div className="grid gap-5">
      <p role="alert" className="rounded-xl bg-bad-soft px-3 py-2.5 text-bad">{state.expired ? "This link has run out or was already used" : "This link is not complete. Open it from the email again"}</p>
      <Link href="/forgot" className="press flex h-12 items-center justify-center rounded-xl bg-accent font-medium text-white hover:bg-accent-hover">Get a new link</Link>
      <Link href="/login" className="press flex h-11 items-center justify-center rounded-lg font-medium text-accent-ink hover:underline">Back to sign in</Link>
    </div>
  );
  return (
    <form action={action} className="grid gap-5">
      <input type="hidden" name="token" value={state.token ?? token ?? ""} />
      <Field label="New password">
        {(p) => (
          <span className="relative block">
            <Input {...p} name="password" type={show ? "text" : "password"} autoComplete="new-password" required minLength={8} maxLength={72} value={value} onChange={(e) => setValue(e.target.value)} className="h-12 pr-12 md:h-12" />
            <IconButton label={show ? "Hide password" : "Show password"} onClick={() => setShow(!show)} className="absolute right-1 top-1/2 -translate-y-1/2">{show ? <EyeOff {...icon} /> : <Eye {...icon} />}</IconButton>
          </span>
        )}
      </Field>
      {state.error && <p role="alert" className="rounded-xl bg-bad-soft px-3 py-2.5 text-bad">{state.error}</p>}
      <Button type="submit" variant="primary" size="lg" disabled={pending || !token} className="w-full">{pending ? <><InlineLoader variant="signal" size={16} color="#ffffff" /> Saving</> : "Save and sign in"}</Button>
    </form>
  );
}
