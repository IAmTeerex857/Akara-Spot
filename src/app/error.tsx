"use client";

import { Button } from "@/components/ui";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="grid min-h-dvh place-content-center justify-items-center gap-2 px-6 text-center">
      <h1 className="text-2xl tracking-[-0.02em]">Something went wrong</h1>
      <p className="mb-4 text-ink-3">Check your connection, then try again</p>
      <Button variant="primary" onClick={reset}>Try again</Button>
    </main>
  );
}
