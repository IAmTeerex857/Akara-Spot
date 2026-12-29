import { signOut } from "@/app/login/actions";
import { ForgetRecords } from "./forget-records";
import { Logo } from "./logo";

export function NoAccess() {
  return (
    <main className="grid min-h-dvh place-content-center justify-items-center gap-2 px-6 text-center">
      <ForgetRecords />
      <Logo className="mb-4 h-24 text-accent-ink" />
      <h1 className="text-2xl tracking-[-0.02em]">This login has been switched off</h1>
      <p className="mb-4 text-ink-3">Ask the owner to switch it back on</p>
      <form action={signOut}><button type="submit" className="press h-11 rounded-xl bg-accent px-4 font-medium text-white hover:bg-accent-hover">Sign out</button></form>
    </main>
  );
}
