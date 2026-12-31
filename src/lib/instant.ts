"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ALL } from "@/components/nav";
import { mayOpen } from "./me";
import { supabase } from "./supabase/client";
import type { Me } from "./types";

const PAGES = [...ALL.map((i) => i.href), "/deliveries/new", "/orders?status=pending", "/orders?status=pre"];

/** Fetches every page this person may open ahead of time. Pages hold no records, so opening one then needs no server. */
export function useInstantPages(me: Me, path: string) {
  const router = useRouter();
  useEffect(() => {
    // Asking again for a page that is still fresh costs nothing.
    const warm = () => {
      if (document.visibilityState === "visible") PAGES.filter((p) => mayOpen(me, p.split("?")[0])).forEach((p) => router.prefetch(p, { kind: "full" }));
    };
    warm();
    document.addEventListener("visibilitychange", warm);
    return () => document.removeEventListener("visibilitychange", warm);
  }, [me, router]);

  // Changing page no longer asks the server, so notice here when this person signed out in another tab.
  useEffect(() => {
    const check = async () => {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      const { data, error } = await supabase().auth.getSession();
      // An error can just mean a weak signal. Only a session that is really gone sends them to sign in.
      if (!error && !data.session) window.location.assign("/login");
    };
    void check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [path]);
}
