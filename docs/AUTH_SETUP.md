# SSBT Authentication Setup Guide (Supabase + Google OAuth + Other Providers)

This project implements **real, fail-closed Supabase Authentication** with PKCE OAuth callback handling (`/auth/callback`) and FastAPI JWT verification.

> **Why Google Sign-In currently shows "Authentication Provider Not Configured":**  
> No Supabase credentials (`VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`) are committed to Git (secrets must never be hardcoded). Complete the steps below once to connect your real Supabase project and Google OAuth credentials.

---

## Step 1: Create or Select a Supabase Project
1. Go to https://supabase.com and sign in.
2. Click **New project** (or select your existing SSBT project).
3. Choose an organization, project name (e.g., `ssbt-shm-auth`), database password, and region, then click **Create new project**.

## Step 2: Obtain Supabase Project URL and Anon/Publishable Key
1. In your Supabase project dashboard, open **Project Settings → API** (or **API Keys**).
2. Copy:
   - **Project URL** (looks like `https://abcdefghijklm.supabase.co`) → this is `VITE_SUPABASE_URL`
   - **anon / publishable public key** (starts with `eyJ...` or `sb_publishable_...`) → this is `VITE_SUPABASE_ANON_KEY`
3. **Never** copy or expose the `service_role` / secret key in the frontend!

## Step 3: Enable Google in Supabase
1. In your Supabase dashboard, go to **Authentication → Sign In / Providers** (or **Authentication → Providers**).
2. Click **Google** and toggle **Enable Sign in with Google** ON.
3. Copy the **Callback URL (for OAuth)** displayed on that panel. It has this exact format:
   ```text
   https://<YOUR_PROJECT_ID>.supabase.co/auth/v1/callback
   ```
   Keep this tab open — you will paste your Google Client ID and Client Secret here in Step 5.

## Step 4: Create Google OAuth Credentials in Google Cloud Console
1. Go to https://console.cloud.google.com/ and select or create a project.
2. Open **APIs & Services → OAuth consent screen**:
   - Choose **External** (or Internal for Google Workspace only).
   - Fill in App name (`SSBT Structural Health Monitoring`), User support email, and Developer contact email.
   - Add scopes: `email`, `profile`, `openid`.
   - Save (if in Testing mode, add your test Google account under **Test users**).
3. Open **APIs & Services → Credentials → + Create Credentials → OAuth client ID**:
   - Application type: **Web application**
   - Name: `SSBT SHM Web Client`
   - **Authorized JavaScript origins:**
     - `http://localhost:5173`
     - `https://ravi-nithishkumar.github.io`
   - **Authorized redirect URIs** (paste the Supabase callback URL from Step 3):
     - `https://<YOUR_PROJECT_ID>.supabase.co/auth/v1/callback`
4. Click **Create** and copy the generated **Client ID** and **Client Secret**.

## Step 5: Enter Google Client ID and Client Secret in Supabase
1. Return to the **Google** provider settings in Supabase (**Authentication → Sign In / Providers → Google**).
2. Paste your Google **Client ID** and **Client Secret**.
3. Click **Save**.

## Step 6: Verify Supabase Callback URL in Google Cloud Console
Double-check that the URI listed in Google Cloud Console **Authorized redirect URIs** is **character-for-character identical** to the callback URL shown in Supabase:
```text
https://<YOUR_PROJECT_ID>.supabase.co/auth/v1/callback
```
*(Do NOT put your GitHub Pages URL in Google Cloud Console's redirect URI — Google redirects to Supabase, and Supabase then redirects back to your app's `/auth/callback`.)*

## Step 7: Configure Website URL and Redirect URLs in Supabase
In Supabase, open **Authentication → URL Configuration**:
- **Site URL:**
  ```text
  https://ravi-nithishkumar.github.io/SSBT-Structural-Monitoring/
  ```
- **Redirect URLs** (add all of these):
  ```text
  https://ravi-nithishkumar.github.io/SSBT-Structural-Monitoring/
  https://ravi-nithishkumar.github.io/SSBT-Structural-Monitoring/auth/callback
  http://localhost:5173/
  http://localhost:5173/auth/callback
  ```
Click **Save**.

## Step 8: Configure Environment Variables

### A. Local Development (`frontend/.env.local`)
Copy `frontend/.env.example` to `frontend/.env.local` and fill in your real values:
```env
VITE_SUPABASE_URL=https://<YOUR_PROJECT_ID>.supabase.co
VITE_SUPABASE_ANON_KEY=<YOUR_SUPABASE_ANON_OR_PUBLISHABLE_KEY>
VITE_API_BASE_URL=http://127.0.0.1:8000
```
*(Leave `VITE_API_BASE_URL` empty if running standalone with simulated local fallback.)*

### B. GitHub Pages Deployment (GitHub Actions Secrets)
This repository includes `.github/workflows/deploy-pages.yml` which injects your secrets automatically at build time and deploys `frontend/dist` to `gh-pages`:
1. Open your GitHub repo: **Settings → Secrets and variables → Actions**.
2. Add these **Repository secrets**:
   - `VITE_SUPABASE_URL` → your Supabase Project URL
   - `VITE_SUPABASE_ANON_KEY` → your Supabase anon/publishable key
   - `VITE_API_BASE_URL` → your deployed FastAPI HTTPS URL (optional)

### C. Backend FastAPI Environment Variables (`backend/.env` or Cloud Host)
```env
SUPABASE_URL=https://<YOUR_PROJECT_ID>.supabase.co
SUPABASE_ANON_KEY=<YOUR_SUPABASE_ANON_OR_PUBLISHABLE_KEY>
SUPABASE_JWT_SECRET=<YOUR_SUPABASE_JWT_SECRET>
SUPABASE_JWT_AUDIENCE=authenticated
ESP32_INGEST_API_KEY=<STRONG_RANDOM_DEVICE_KEY>
ALLOWED_ORIGINS=http://localhost:5173,https://ravi-nithishkumar.github.io
```

## Step 9: Rebuild and Redeploy
- **Local test:**
  ```powershell
  npm --prefix frontend run dev
  ```
  Open `http://localhost:5173/`, click **Continue with Google**, select your Google account, and verify redirect back to `/auth/callback` → SSBT Dashboard.
- **GitHub Pages deploy:**
  After adding the Repository secrets in Step 8B, go to **GitHub → Actions → Deploy SSBT Frontend to GitHub Pages → Run workflow** (or push to `main`). The workflow runs tests, injects the secrets into Vite, copies `index.html` to `404.html` (for `/auth/callback`), and publishes to `gh-pages`.

---

## Other Authentication Providers (Configure Separately)
None of these providers are active until enabled and configured in Supabase:

### GitHub (`github`)
1. GitHub → **Settings → Developer settings → OAuth Apps → New OAuth App**.
2. Authorization callback URL: `https://<YOUR_PROJECT_ID>.supabase.co/auth/v1/callback`.
3. Paste Client ID & Client Secret in Supabase → **Authentication → Providers → GitHub**.

### Microsoft (`azure`)
1. Microsoft Entra ID (Azure AD) → **App registrations → New registration**.
2. Redirect URI (Web): `https://<YOUR_PROJECT_ID>.supabase.co/auth/v1/callback`.
3. Paste Application (client) ID & Client Secret value in Supabase → **Authentication → Providers → Azure**.

### Apple (`apple`)
1. Apple Developer Portal → **Certificates, Identifiers & Profiles → Services IDs** (enable Sign in with Apple).
2. Return URL: `https://<YOUR_PROJECT_ID>.supabase.co/auth/v1/callback`.
3. Paste Services ID, Team ID, Key ID & `.p8` key in Supabase → **Authentication → Providers → Apple**.

### Email & Password
1. In Supabase → **Authentication → Providers → Email**, keep **Enable Email provider** ON.
2. Enable **Confirm email** for real email verification on sign-up.
3. Password reset emails automatically redirect back to the Site URL where `PASSWORD_RECOVERY` opens the **Set a new password** screen.

---

## Verification Checklist
- [ ] Run `supabase/migrations/001_profiles_rls.sql` in **Supabase Dashboard → SQL Editor** to create `public.profiles` with strict Row Level Security (`auth.uid() = id`).
- [ ] Unconfigured build shows **"Setup Required"** and clear missing-variable diagnostics (never claims "Google login ready").
- [ ] After configuring env vars + Google provider, clicking **Continue with Google** opens Google's real account selection screen.
- [ ] Returning to `/auth/callback?code=...` exchanges the PKCE code, persists the session, cleans the URL bar, and opens the SSBT dashboard.
- [ ] Cancelling Google consent shows a clear cancellation message and stays on the login page.
- [ ] Refreshing the dashboard preserves the authenticated session and displays the user's Google name, email, and avatar in both sidebar and Account Menu.
- [ ] Clicking **Sign Out** clears the session and immediately protects all dashboard routes again.
