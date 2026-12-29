export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
export const configured = Boolean(SUPABASE_URL && SUPABASE_KEY);

/** Roles live in app_metadata, which only the server can write. Office staff and drivers come in phase 2. */
export const isOwner = (claims?: { app_metadata?: unknown } | null) => (claims?.app_metadata as { role?: string } | undefined)?.role === "owner";
