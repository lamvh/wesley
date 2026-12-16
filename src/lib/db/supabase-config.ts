// Supabase connection settings - SERVER-ONLY. The browser never talks to
// Supabase, so none of these are NEXT_PUBLIC_*: they are read at runtime and
// only need to exist as runtime secrets on the host.
const KEYS = ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY"] as const;

export interface SupabaseConfig { url: string; publishableKey: string; secretKey: string }

/** Connection settings, or null when none are set (demo mode: in-memory DB).
 *  A partly filled config throws instead of silently falling back to the demo
 *  DB and its default login. */
export function getSupabaseConfig(): SupabaseConfig | null {
  const url = process.env.SUPABASE_URL?.trim();
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
  const secretKey = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!url && !publishableKey && !secretKey) return null;
  if (!url || !publishableKey || !secretKey) {
    const missing = KEYS.filter((k) => !process.env[k]?.trim());
    throw new Error(`Supabase is partly configured - missing env: ${missing.join(", ")}`);
  }
  return { url, publishableKey, secretKey };
}

/** Session cookies: no browser client exists, so scripts never need them. */
export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  path: "/",
  secure: process.env.NODE_ENV === "production",
} as const;
