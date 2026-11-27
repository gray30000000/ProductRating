import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';

export const isConfigured = !!(environment.supabaseUrl && environment.supabaseKey);

let client: SupabaseClient | null = null;

/** The shared Supabase client. Only call this when `isConfigured` is true. */
export function supabase(): SupabaseClient {
  if (!isConfigured) throw new Error('Supabase is not configured (see src/environments/environment.ts)');
  client ??= createClient(environment.supabaseUrl, environment.supabaseKey, {
    auth: {
      // PKCE puts the login code in ?code=… instead of the URL hash, which the hash router uses.
      flowType: 'pkce',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  return client;
}

/** Throws the Supabase error (if any) and returns the data. */
export function unwrap<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

export function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === 'object' && e && 'message' in e) return String((e as { message: unknown }).message);
  return String(e);
}
