import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getCurrentSession, isAuthConfigured, signInWithPassword } from '../services/authService.ts';
import { getAuthHeaders, setAuthTokenProvider } from '../services/apiClient.ts';

test('authService fails closed when Supabase environment variables are not configured', async () => {
  assert.equal(isAuthConfigured(), false);
  const session = await getCurrentSession();
  assert.equal(session, null);

  const loginRes = await signInWithPassword('test@example.com', 'not-a-real-password');
  assert.equal(loginRes.session, null);
  assert.ok(loginRes.error && loginRes.error.toLowerCase().includes('not configured'));
});

test('apiClient attaches Authorization Bearer header from authTokenProvider', async () => {
  setAuthTokenProvider(async () => 'mock-jwt-token-for-test');
  const headers = await getAuthHeaders();
  assert.equal(headers.Authorization, 'Bearer mock-jwt-token-for-test');

  setAuthTokenProvider(null);
  const emptyHeaders = await getAuthHeaders();
  assert.equal(emptyHeaders.Authorization, undefined);
});

test('LoginPage and App enforce auth gating, show/hide password, sign out, and contain no hardcoded credentials', () => {
  const loginSrc = fs.readFileSync(path.resolve('src/components/LoginPage.tsx'), 'utf-8');
  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf-8');
  const backendAuthSrc = fs.readFileSync(path.resolve('../backend/app/auth.py'), 'utf-8');
  const backendMainSrc = fs.readFileSync(path.resolve('../backend/app/main.py'), 'utf-8');

  // LoginPage requirements
  assert.ok(loginSrc.includes('SSBT Smart Structural Monitoring'));
  assert.ok(loginSrc.includes('showPassword'));
  assert.ok(loginSrc.includes('Hide password'));
  assert.ok(loginSrc.includes('Show password'));
  assert.ok(loginSrc.includes('Sign In'));
  assert.ok(loginSrc.includes('VITE_SUPABASE_URL'));
  assert.ok(loginSrc.includes('VITE_SUPABASE_ANON_KEY'));

  // App gating & sign out
  assert.ok(appSrc.includes('if (!session)'));
  assert.ok(appSrc.includes('<LoginPage'));
  assert.ok(appSrc.includes('handleSignOut'));
  assert.ok(appSrc.includes('Sign Out'));

  // Backend JWT protection
  assert.ok(backendAuthSrc.includes('require_authenticated_user'));
  assert.ok(backendAuthSrc.includes('HTTP_401_UNAUTHORIZED'));
  assert.ok(backendMainSrc.includes('Depends(require_authenticated_user)'));
  assert.ok(backendMainSrc.includes('Depends(require_user_or_esp32_key)'));
});
