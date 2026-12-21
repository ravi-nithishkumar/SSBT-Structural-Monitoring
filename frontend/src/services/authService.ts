import {
  type AuthChangeEvent,
  type Session,
  type SupabaseClient,
  type User,
  createClient,
} from '@supabase/supabase-js';

export type OAuthProviderId = 'google' | 'github' | 'azure' | 'apple';

export interface UserProfile {
  fullName: string;
  email: string;
  avatarUrl: string | null;
  provider: string;
}

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
const SUPABASE_URL = (env.VITE_SUPABASE_URL || '').trim();
const SUPABASE_ANON_KEY = (env.VITE_SUPABASE_ANON_KEY || '').trim();

export function isAuthConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY && SUPABASE_URL.startsWith('https://'));
}

export function getAuthRedirectUrl(): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}${window.location.pathname}`;
}

export function getUserProfile(user: User | null | undefined): UserProfile {
  if (!user) {
    return { fullName: 'Authorized User', email: '', avatarUrl: null, provider: 'unknown' };
  }
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const appMeta = (user.app_metadata ?? {}) as Record<string, unknown>;

  const rawName =
    (typeof meta.full_name === 'string' && meta.full_name) ||
    (typeof meta.name === 'string' && meta.name) ||
    (typeof meta.preferred_username === 'string' && meta.preferred_username) ||
    (typeof meta.user_name === 'string' && meta.user_name) ||
    (user.email ? user.email.split('@')[0] : 'Authorized User');

  const rawAvatar =
    (typeof meta.avatar_url === 'string' && meta.avatar_url) ||
    (typeof meta.picture === 'string' && meta.picture) ||
    null;

  const provider =
    (typeof appMeta.provider === 'string' && appMeta.provider) || 'email';

  return {
    fullName: rawName,
    email: user.email ?? '',
    avatarUrl: rawAvatar,
    provider,
  };
}

/**
 * Inspects URL query/hash for OAuth errors (e.g. cancelled consent screen or misconfigured callback)
 * and returns a user-friendly message without leaking raw tokens.
 */
export function parseAuthRedirectError(): string | null {
  if (typeof window === 'undefined') return null;

  const searchParams = new URLSearchParams(window.location.search);
  const hashStr = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : window.location.hash;
  const hashParams = new URLSearchParams(hashStr);

  const errCode = searchParams.get('error') || hashParams.get('error');
  const errDesc = searchParams.get('error_description') || hashParams.get('error_description');

  if (!errCode && !errDesc) return null;

  // Clean error params from the address bar so reloads don't repeat stale alerts
  if (window.history && window.history.replaceState) {
    window.history.replaceState({}, document.title, getAuthRedirectUrl());
  }

  if (errCode === 'access_denied') {
    return 'Sign-in was cancelled before completing authorization. Please try again.';
  }
  return decodeURIComponent((errDesc || errCode || 'Authentication error occurred.').replace(/\+/g, ' '));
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
        flowType: 'pkce',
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

export async function signInWithOAuthProvider(
  provider: OAuthProviderId
): Promise<{ error: string | null }> {
  const client = getClient();
  if (!client) {
    return {
      error:
        'Authentication provider is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to enable OAuth sign-in.',
    };
  }

  const redirectTo = getAuthRedirectUrl();
  const options: {
    redirectTo: string;
    scopes?: string;
    queryParams?: Record<string, string>;
  } = { redirectTo };

  if (provider === 'azure') {
    options.scopes = 'email profile openid';
  }
  if (provider === 'google') {
    options.queryParams = { prompt: 'select_account' };
  }

  const { error } = await client.auth.signInWithOAuth({
    provider,
    options,
  });

  if (error) {
    return { error: error.message || `Unable to start ${provider} sign-in.` };
  }
  return { error: null };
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

export async function signUpWithPassword(
  email: string,
  password: string,
  fullName: string
): Promise<{ needsEmailVerification: boolean; session: Session | null; error: string | null }> {
  const client = getClient();
  if (!client) {
    return {
      needsEmailVerification: false,
      session: null,
      error:
        'Authentication provider is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY environment variables.',
    };
  }

  const trimmedEmail = email.trim();
  const trimmedName = fullName.trim();
  if (!trimmedEmail || !password) {
    return { needsEmailVerification: false, session: null, error: 'Email and password are required.' };
  }
  if (password.length < 8) {
    return {
      needsEmailVerification: false,
      session: null,
      error: 'Password must be at least 8 characters long.',
    };
  }

  const { data, error } = await client.auth.signUp({
    email: trimmedEmail,
    password,
    options: {
      emailRedirectTo: getAuthRedirectUrl(),
      data: trimmedName ? { full_name: trimmedName } : undefined,
    },
  });

  if (error) {
    return { needsEmailVerification: false, session: null, error: error.message || 'Unable to create account.' };
  }
  return {
    needsEmailVerification: !data.session,
    session: data.session,
    error: null,
  };
}

export async function requestPasswordReset(email: string): Promise<{ error: string | null }> {
  const client = getClient();
  if (!client) {
    return {
      error:
        'Authentication provider is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY environment variables.',
    };
  }
  const trimmedEmail = email.trim();
  if (!trimmedEmail) {
    return { error: 'Please enter your email address first.' };
  }

  const { error } = await client.auth.resetPasswordForEmail(trimmedEmail, {
    redirectTo: getAuthRedirectUrl(),
  });
  if (error) {
    return { error: error.message || 'Unable to send password reset email.' };
  }
  return { error: null };
}

export async function updateUserPassword(newPassword: string): Promise<{ error: string | null }> {
  const client = getClient();
  if (!client) {
    return { error: 'Authentication provider is not configured.' };
  }
  if (newPassword.length < 8) {
    return { error: 'New password must be at least 8 characters long.' };
  }
  const { error } = await client.auth.updateUser({ password: newPassword });
  if (error) {
    return { error: error.message || 'Unable to update password.' };
  }
  return { error: null };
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
