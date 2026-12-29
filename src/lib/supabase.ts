import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function normalizeSupabaseUrl(raw?: string): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, '');
}

const rawUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const rawKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
  import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined;

export const SUPABASE_URL = normalizeSupabaseUrl(rawUrl);
const SUPABASE_PUBLISHABLE_KEY = (rawKey ?? '').trim();

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);

const globalForSupabase = globalThis as typeof globalThis & {
  __my2027SupabaseClient?: SupabaseClient | null;
};

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? (globalForSupabase.__my2027SupabaseClient ??= createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    }))
  : null;

/**
 * Fallback cleanup used only if supabase.auth.signOut() fails due to network or iframe errors.
 * Clears only Supabase auth session tokens — never touches planner data keys.
 */
export function clearSupabaseAuthStorage(): void {
  const clearFrom = (storage: Storage) => {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < storage.length; i += 1) {
        const key = storage.key(i);
        if (key && /^sb-.*-auth-token$/i.test(key)) {
          keysToRemove.push(key);
        }
      }
      for (const key of keysToRemove) {
        storage.removeItem(key);
      }
    } catch {
      // Ignore storage access errors
    }
  };
  if (typeof window !== 'undefined') {
    clearFrom(window.localStorage);
    clearFrom(window.sessionStorage);
  }
}
