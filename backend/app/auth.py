"""JWT Authentication verification for the SSBT FastAPI backend (Supabase Auth)."""

from __future__ import annotations

import hmac
import os
from typing import Any, Dict

import httpx
import jwt
from fastapi import Header, HTTPException, status

SUPABASE_URL = os.getenv("SUPABASE_URL", "").rstrip("/")
SUPABASE_ANON_KEY = os.getenv("SUPABASE_ANON_KEY", "")
SUPABASE_JWT_SECRET = os.getenv("SUPABASE_JWT_SECRET", "")
SUPABASE_JWT_AUDIENCE = os.getenv("SUPABASE_JWT_AUDIENCE", "authenticated")
ESP32_INGEST_API_KEY = os.getenv("ESP32_INGEST_API_KEY", "")


def _verify_token_via_secret(token: str) -> Dict[str, Any]:
    try:
        payload = jwt.decode(
            token,
            SUPABASE_JWT_SECRET,
            algorithms=["HS256"],
            audience=SUPABASE_JWT_AUDIENCE,
        )
        return payload
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid or expired authentication token: {exc}",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc


def _verify_token_via_supabase_api(token: str) -> Dict[str, Any]:
    if not SUPABASE_URL or not SUPABASE_ANON_KEY:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Backend authentication provider is not configured (set SUPABASE_JWT_SECRET or SUPABASE_URL + SUPABASE_ANON_KEY).",
        )
    try:
        with httpx.Client(timeout=5.0) as client:
            resp = client.get(
                f"{SUPABASE_URL}/auth/v1/user",
                headers={"Authorization": f"Bearer {token}", "apikey": SUPABASE_ANON_KEY},
            )
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to contact authentication provider.",
        ) from exc

    if resp.status_code != 200:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session token.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return resp.json()


def require_authenticated_user(
    authorization: str | None = Header(default=None),
) -> Dict[str, Any]:
    """Fail-closed FastAPI dependency that verifies a Supabase Bearer JWT."""
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Provide a valid Authorization: Bearer <token> header.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = authorization.split(" ", 1)[1].strip()
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Empty bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if SUPABASE_JWT_SECRET:
        return _verify_token_via_secret(token)
    return _verify_token_via_supabase_api(token)


def require_user_or_esp32_key(
    authorization: str | None = Header(default=None),
    x_esp32_api_key: str | None = Header(default=None, alias="X-ESP32-API-Key"),
) -> Dict[str, Any]:
    """Allows either an authenticated user JWT or a configured ESP32 ingest API key."""
    if ESP32_INGEST_API_KEY and x_esp32_api_key:
        if hmac.compare_digest(x_esp32_api_key, ESP32_INGEST_API_KEY):
            return {"role": "esp32_device", "sub": "esp32-ingest"}
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid ESP32 ingest API key.",
        )
    return require_authenticated_user(authorization)
