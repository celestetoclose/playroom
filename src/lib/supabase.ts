import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

export const isSupabaseConfigured =
  supabaseUrl.length > 0 &&
  supabaseAnonKey.length > 0 &&
  !supabaseUrl.includes('YOUR_PROJECT_REF');

export const isAppleAuthEnabled =
  String(import.meta.env.VITE_ENABLE_APPLE_AUTH ?? 'false').toLowerCase() === 'true';

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export function getAppBaseUrl(): string {
  const configured = (import.meta.env.VITE_APP_URL ?? '').trim();
  if (typeof window !== 'undefined' && window.location.origin) {
    return window.location.origin;
  }
  return configured || 'https://playroom.vercel.app';
}
