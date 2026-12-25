import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  computePasswordStrength,
  getAppBaseUrl,
  getAuthConfigStatus,
  getAuthRedirectUrl,
  getCurrentSession,
  getUserProfile,
  isAuthConfigured,
  requestPasswordReset,
  signInWithOAuthProvider,
  signInWithPassword,
  signUpWithPassword,
} from '../services/authService.ts';
import { getAuthHeaders, setAuthTokenProvider } from '../services/apiClient.ts';

test('authService fails closed across email, signup, reset, and all 4 OAuth providers when unconfigured', async () => {
  const status = getAuthConfigStatus();
  assert.equal(status.configured, false);
  assert.ok(status.missingKeys.includes('VITE_SUPABASE_URL'));
  assert.ok(status.missingKeys.includes('VITE_SUPABASE_ANON_KEY'));
  assert.ok(status.message?.includes('VITE_SUPABASE_URL'));
  assert.equal(isAuthConfigured(), false);
  assert.equal(await getCurrentSession(), null);

  const loginRes = await signInWithPassword('test@example.com', 'not-a-real-password');
  assert.equal(loginRes.session, null);
  assert.ok(loginRes.error?.toLowerCase().includes('missing or invalid'));

  const signUpRes = await signUpWithPassword('test@example.com', 'StrongPass123!', 'Test User');
  assert.equal(signUpRes.session, null);
  assert.ok(signUpRes.error?.toLowerCase().includes('missing or invalid'));

  const resetRes = await requestPasswordReset('test@example.com');
  assert.ok(resetRes.error?.toLowerCase().includes('missing or invalid'));

  for (const provider of ['google', 'github', 'azure', 'apple'] as const) {
    const oauthRes = await signInWithOAuthProvider(provider);
    assert.ok(oauthRes.error?.toLowerCase().includes('missing or invalid'));
  }

  // Callback URL helpers handle missing window safely in Node test environment
  assert.equal(getAppBaseUrl(), '');
  assert.equal(getAuthRedirectUrl(), '');
});

test('getUserProfile extracts name, email, and avatar across OAuth provider metadata', () => {
  const googleProfile = getUserProfile({
    id: 'u1',
    email: 'alice@example.com',
    app_metadata: { provider: 'google' },
    user_metadata: { full_name: 'Alice Engineer', picture: 'https://example.com/alice.png' },
    aud: 'authenticated',
    created_at: '2026-01-01T00:00:00Z',
  });
  assert.equal(googleProfile.fullName, 'Alice Engineer');
  assert.equal(googleProfile.email, 'alice@example.com');
  assert.equal(googleProfile.avatarUrl, 'https://example.com/alice.png');
  assert.equal(googleProfile.provider, 'google');
});

test('apiClient attaches Authorization Bearer header from authTokenProvider', async () => {
  setAuthTokenProvider(async () => 'mock-jwt-token-for-test');
  const headers = await getAuthHeaders();
  assert.equal(headers.Authorization, 'Bearer mock-jwt-token-for-test');

  setAuthTokenProvider(null);
  const emptyHeaders = await getAuthHeaders();
  assert.equal(emptyHeaders.Authorization, undefined);
});

test('LoginPage provides honest Demo Login mode, removes broken OAuth UI, and keeps backend JWT enforcement', () => {
  const loginSrc = fs.readFileSync(path.resolve('src/components/LoginPage.tsx'), 'utf-8');
  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf-8');
  const backendAuthSrc = fs.readFileSync(path.resolve('../backend/app/auth.py'), 'utf-8');
  const backendMainSrc = fs.readFileSync(path.resolve('../backend/app/main.py'), 'utf-8');

  // Required headings, Demo Login button, honest notice, and email flows
  assert.ok(loginSrc.includes('Welcome to SSBT'));
  assert.ok(loginSrc.includes('Sign in to access the Structural Health Monitoring Dashboard.'));
  assert.ok(loginSrc.includes('Demo Mode – Not Secure Authentication'));
  assert.ok(loginSrc.includes('Demo Login'));
  assert.ok(loginSrc.includes('onEnterDemo'));
  assert.ok(!loginSrc.includes('Continue with Google'));
  assert.ok(loginSrc.includes('Continue with Email and Password'));
  assert.ok(loginSrc.includes('Forgot password?'));
  assert.ok(loginSrc.includes('Create Account / Sign Up'));
  assert.ok(loginSrc.includes('Terms of Service'));
  assert.ok(loginSrc.includes('Privacy Policy'));
  assert.ok(loginSrc.includes('Hide password'));
  assert.ok(loginSrc.includes('Show password'));

  // App gating, Demo Mode session handling, profile display & sign out
  assert.ok(appSrc.includes('ssbt_demo_mode'));
  assert.ok(appSrc.includes('if ((!session && !demoMode) || passwordRecovery)'));
  assert.ok(appSrc.includes('Demo Mode – Not Secure Authentication'));
  assert.ok(appSrc.includes('getUserProfile'));
  assert.ok(appSrc.includes('userProfile.avatarUrl'));
  assert.ok(appSrc.includes('userProfile.fullName'));
  assert.ok(appSrc.includes('userProfile.email'));
  assert.ok(appSrc.includes('Sign Out'));

  // Backend JWT protection remains strictly fail-closed
  assert.ok(backendAuthSrc.includes('require_authenticated_user'));
  assert.ok(backendAuthSrc.includes('HTTP_401_UNAUTHORIZED'));
  assert.ok(backendMainSrc.includes('Depends(require_authenticated_user)'));
  assert.ok(backendMainSrc.includes('Depends(require_user_or_esp32_key)'));

  // Password strength, Remember Session, Terms acceptance & Supabase RLS migration
  assert.equal(computePasswordStrength('abc').score, 0);
  assert.equal(computePasswordStrength('StrongP@ss123').score, 4);
  assert.ok(loginSrc.includes('Remember session on this device'));
  assert.ok(loginSrc.includes('Password strength'));
  assert.ok(loginSrc.includes('acceptedTerms'));
  assert.ok(appSrc.includes('accountMenuOpen'));

  const rlsSql = fs.readFileSync(path.resolve('../supabase/migrations/001_profiles_rls.sql'), 'utf-8');
  assert.ok(rlsSql.includes('enable row level security'));
  assert.ok(rlsSql.includes('auth.uid() = id'));
  assert.ok(rlsSql.includes('handle_new_user'));
});
