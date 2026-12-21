import { type AuthChangeEvent, type Session, type SupabaseClient, type User, createClient } from '@supabase/supabase-js';

export interface AuthState {
  configured: boolean;
  session: Session | null;
  user: User | null;
  accessToken: string | null;
}

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
const SUPABASE_URL = (env.VITE_SUPABASE_URL || '').trim();
const SUPABASE_ANON_KEY = (env.VITE_SUPABASE_ANON_KEY || '').trim();

export function isAuthConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY && SUPABASE_URL.startsWith('https://'));
}

let cachedClient: SupabaseClient | null = null;

function getClient(): SupabaseClient | null {
  if (!isAuthConfigured()) return null;
  if (!cachedClient) {
    cachedClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'ssbt_shm_supabase_auth',
      },
    });
  }
  return cachedClient;
}

export async function getCurrentSession(): Promise<Session | null> {
  const client = getClient();
  if (!client) return null;
  const { data, error } = await client.auth.getSession();
  if (error) return null;
  return data.session;
}

export async function getAccessToken(): Promise<string | null> {
  const session = await getCurrentSession();
  return session?.access_token ?? null;
}

export async function signInWithPassword(
  email: string,
  password: string
): Promise<{ session: Session | null; error: string | null }> {
  const client = getClient();
  if (!client) {
    return {
      session: null,
      error:
        'Authentication provider is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY environment variables.',
    };
  }

  const trimmedEmail = email.trim();
  if (!trimmedEmail || !password) {
    return { session: null, error: 'Please enter both your email address and password.' };
  }

  const { data, error } = await client.auth.signInWithPassword({
    email: trimmedEmail,
    password,
  });

  if (error) {
    return { session: null, error: error.message || 'Invalid email or password.' };
  }
  return { session: data.session, error: null };
}

export async function signOutUser(): Promise<{ error: string | null }> {
  const client = getClient();
  if (!client) return { error: null };
  const { error } = await client.auth.signOut({ scope: 'local' });
  if (error) return { error: error.message };
  return { error: null };
}

export function subscribeAuthChanges(
  callback: (event: AuthChangeEvent, session: Session | null) => void
): () => void {
  const client = getClient();
  if (!client) return () => {};
  const { data } = client.auth.onAuthStateChange((event, session) => {
    callback(event, session);
  });
  return () => {
    data.subscription.unsubscribe();
  };
}
