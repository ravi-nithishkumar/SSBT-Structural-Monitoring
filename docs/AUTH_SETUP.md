# Secure Authentication Setup (Supabase Auth + FastAPI JWT Verification)

This project implements **real, fail-closed authentication** using **Supabase Auth** on the frontend and **cryptographic JWT verification** on the FastAPI backend.

No passwords are hardcoded in JavaScript, and there is no fake frontend-only login bypass. Because GitHub Pages is static hosting, real user identity and session security are handled by Supabase Auth and verified on the backend before serving protected sensor/project data.

## 1. Create a Supabase Project
1. Sign in to https://supabase.com and create a new project.
2. In **Authentication → Providers**, keep **Email** enabled.
3. In **Authentication → Users**, create authorized user accounts (e.g., project engineers/reviewers).
   - Optionally disable public sign-ups in **Authentication → Sign In / Providers → Allow new users to sign up** so only invited users can access the dashboard.
4. Copy these values from **Project Settings → API**:
   - **Project URL** (`SUPABASE_URL` / `VITE_SUPABASE_URL`)
   - **anon public key** (`SUPABASE_ANON_KEY` / `VITE_SUPABASE_ANON_KEY`) — safe for frontend builds
   - **JWT Secret** (`SUPABASE_JWT_SECRET`) — **backend only, never commit or expose to frontend!**

## 2. Configure Frontend (Local Development)
Copy `frontend/.env.example` to `frontend/.env.local` and fill in your values:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_PUBLIC_KEY
VITE_API_BASE_URL=http://127.0.0.1:8000
```

## 3. Configure GitHub Pages Deployment Secrets
When building `frontend/dist` for GitHub Pages (e.g., via GitHub Actions), add these repository secrets under **Settings → Secrets and variables → Actions**:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_API_BASE_URL` (your deployed FastAPI HTTPS URL, e.g., Render / Railway / Fly.io)

## 4. Configure Backend (FastAPI)
Copy `backend/.env.example` to `backend/.env` (or configure environment variables in your cloud host):

```env
SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_PUBLIC_KEY
SUPABASE_JWT_SECRET=YOUR_SUPABASE_JWT_SECRET
SUPABASE_JWT_AUDIENCE=authenticated
ESP32_INGEST_API_KEY=STRONG_RANDOM_DEVICE_KEY
ALLOWED_ORIGINS=http://localhost:5173,https://ravi-nithishkumar.github.io
```

Every protected FastAPI endpoint requires `Authorization: Bearer <supabase_access_token>` and returns `401 Unauthorized` when missing, malformed, or expired. Headless ESP32 sensor nodes may authenticate to `POST /api/sensors/esp32/ingest` using the `X-ESP32-API-Key` header.
