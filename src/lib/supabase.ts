import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabaseKey = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  ''
).trim();

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseKey &&
    !supabaseUrl.includes('YOUR-PROJECT-REF') &&
    !supabaseKey.includes('YOUR_SUPABASE')
);

const projectRefMatch = supabaseUrl.match(/^https:\/\/([a-z0-9-]+)\.supabase\.co/i);
export const supabaseProjectRef: string | null = projectRefMatch ? projectRefMatch[1] : null;

export const isSupabaseBackendActive =
  isSupabaseConfigured && import.meta.env.VITE_DATA_BACKEND === 'supabase';

let runtimeBackendOverride: 'firebase' | 'supabase' | null = null;

export function setRuntimeBackendOverride(mode: 'firebase' | 'supabase' | null): void {
  runtimeBackendOverride = mode;
}

export function isEffectiveSupabaseBackend(): boolean {
  if (runtimeBackendOverride === 'firebase') return false;
  if (runtimeBackendOverride === 'supabase') return isSupabaseConfigured;
  return isSupabaseBackendActive;
}

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export async function checkSupabaseGoogleProviderEnabled(): Promise<boolean | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/settings`, {
      headers: { apikey: supabaseKey },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { external?: { google?: boolean } };
    if (typeof data.external?.google === 'boolean') {
      return data.external.google;
    }
    return null;
  } catch {
    return null;
  }
}
