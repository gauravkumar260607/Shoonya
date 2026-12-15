import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';

const STORAGE_BUCKET = 'adivaani-media';

let adminClient: SupabaseClient | null = null;
let authVerifierClient: SupabaseClient | null = null;

function getSupabaseUrl(): string {
  return (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
}

export function hasSupabaseAdminStorage(): boolean {
  return Boolean(getSupabaseUrl() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
}

export function getSupabaseAdminClient(): SupabaseClient | null {
  const url = getSupabaseUrl();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey) return null;
  if (!adminClient) {
    adminClient = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return adminClient;
}

function getSupabaseAuthVerifier(): SupabaseClient | null {
  const url = getSupabaseUrl();
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.VITE_SUPABASE_ANON_KEY?.trim();
  if (!url || !key) return null;
  if (!authVerifierClient) {
    authVerifierClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return authVerifierClient;
}

export async function verifySupabaseJwt(
  token: string
): Promise<{ uid: string; email?: string; name?: string } | null> {
  const client = getSupabaseAuthVerifier();
  if (!client || !token) return null;
  try {
    const { data, error } = await client.auth.getUser(token);
    if (error || !data?.user) return null;
    const meta = data.user.user_metadata as Record<string, unknown> | undefined;
    return {
      uid: data.user.id,
      email: data.user.email || undefined,
      name:
        typeof meta?.full_name === 'string'
          ? meta.full_name
          : typeof meta?.name === 'string'
            ? meta.name
            : undefined,
    };
  } catch {
    return null;
  }
}

export async function uploadBufferToSupabase(params: {
  storageKey: string;
  buffer: Buffer;
  mimeType: string;
}): Promise<boolean> {
  const client = getSupabaseAdminClient();
  if (!client) return false;
  const { error } = await client.storage.from(STORAGE_BUCKET).upload(params.storageKey, params.buffer, {
    contentType: params.mimeType || 'application/octet-stream',
    upsert: true,
  });
  if (error) {
    throw new Error(`Supabase Storage upload failed: ${error.message}`);
  }
  return true;
}

export async function downloadBufferFromSupabase(
  storageKey: string
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const client = getSupabaseAdminClient();
  if (!client) return null;
  const { data, error } = await client.storage.from(STORAGE_BUCKET).download(storageKey);
  if (error || !data) return null;
  const arr = await data.arrayBuffer();
  return {
    buffer: Buffer.from(arr),
    mimeType: data.type || 'application/octet-stream',
  };
}

export async function deleteFromSupabaseStorage(storageKey: string): Promise<boolean> {
  const client = getSupabaseAdminClient();
  if (!client) return false;
  const { error } = await client.storage.from(STORAGE_BUCKET).remove([storageKey]);
  return !error;
}

export async function bridgeFirebaseUserToSupabaseSession(params: {
  email: string;
  displayName?: string;
}): Promise<{
  bridged: boolean;
  tokenHash?: string;
  verificationType?: string;
  email?: string;
  reason?: string;
}> {
  const client = getSupabaseAdminClient();
  if (!client) {
    return { bridged: false, reason: 'SUPABASE_SERVICE_ROLE_KEY is not configured on the server.' };
  }

  const email = params.email.trim().toLowerCase();
  const displayName = (params.displayName || email.split('@')[0] || 'Linguist').trim();

  const { data, error } = await client.auth.admin.generateLink({
    type: 'magiclink',
    email,
    options: {
      data: {
        full_name: displayName,
        auth_bridge: 'firebase_google',
      },
    },
  });

  if (error || !data?.properties?.hashed_token) {
    throw new Error(error?.message || 'Failed to generate Supabase auth bridge token.');
  }

  if (data.user?.id) {
    await client.auth.admin
      .updateUserById(data.user.id, {
        email_confirm: true,
        user_metadata: {
          ...(data.user.user_metadata || {}),
          full_name: displayName,
          auth_bridge: 'firebase_google',
        },
      })
      .catch(() => {});
  }

  return {
    bridged: true,
    tokenHash: data.properties.hashed_token,
    verificationType: data.properties.verification_type || 'magiclink',
    email,
  };
}
