# Secure Authentication Setup (Supabase Auth: OAuth + Email/Password + FastAPI JWT)

This project uses **real, fail-closed Supabase Authentication** supporting:
- **Continue with Google** (`google`)
- **Continue with GitHub** (`github`)
- **Continue with Microsoft** (`azure`)
- **Continue with Apple** (`apple`)
- **Email & Password Sign In / Create Account (Email Verification) / Forgot Password**

No fake login buttons exist, and no passwords or API secrets are hardcoded in JavaScript.

## 1. Supabase Redirect URLs (Required for OAuth & Email Links)
In your **Supabase Dashboard → Authentication → URL Configuration**:
- **Site URL:** `https://ravi-nithishkumar.github.io/SSBT-Structural-Monitoring/`
- **Redirect URLs (add both):**
  - `https://ravi-nithishkumar.github.io/SSBT-Structural-Monitoring/`
  - `http://localhost:5173/`

## 2. Configure OAuth Providers in Supabase
In **Authentication → Providers**, enable each provider you want to use and add the Supabase callback URL shown on that provider's settings page (`https://<YOUR_PROJECT_ID>.supabase.co/auth/v1/callback`) into the provider's developer console:
1. **Google:** Google Cloud Console → OAuth 2.0 Client ID → paste Client ID & Client Secret in Supabase.
2. **GitHub:** GitHub Settings → Developer settings → OAuth Apps → paste Client ID & Client Secret in Supabase.
3. **Microsoft (`azure`):** Microsoft Entra ID (Azure AD) → App registrations → paste Application (client) ID & Client Secret value in Supabase.
4. **Apple:** Apple Developer Portal → Services IDs / Sign in with Apple → paste Services ID, Team ID, Key ID & private key in Supabase.

In **Authentication → Providers → Email**:
- Keep **Enable Email provider** turned on.
- Enable **Confirm email** for email verification on sign-up.

## 3. Environment Variables
### Frontend (`frontend/.env.local` for local dev, or GitHub Actions secrets for deployment)
```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_PUBLIC_KEY
VITE_API_BASE_URL=https://your-fastapi-backend.example.com
```
*(Never put `service_role` or `SUPABASE_JWT_SECRET` in frontend env vars.)*

### Backend (`backend/.env` or cloud host env vars)
```env
SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_PUBLIC_KEY
SUPABASE_JWT_SECRET=YOUR_SUPABASE_JWT_SECRET
SUPABASE_JWT_AUDIENCE=authenticated
ESP32_INGEST_API_KEY=STRONG_RANDOM_DEVICE_KEY
ALLOWED_ORIGINS=http://localhost:5173,https://ravi-nithishkumar.github.io
```

Every protected FastAPI endpoint verifies `Authorization: Bearer <supabase_access_token>` and returns `401 Unauthorized` when missing, invalid, or expired.
