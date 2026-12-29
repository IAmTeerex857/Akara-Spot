"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL } from "./config";

/** One client per browser tab. It carries the signed-in session, and the database decides what that session may do. */
let client: SupabaseClient | undefined;
export const supabase = (): SupabaseClient => (client ??= createBrowserClient(SUPABASE_URL, SUPABASE_KEY));
