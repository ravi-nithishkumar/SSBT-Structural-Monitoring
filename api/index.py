"""Vercel Python Serverless entrypoint mounting the FastAPI SHM backend."""

from __future__ import annotations

import os
import sys
from pathlib import Path

# Ensure serverless-writable SQLite path in Vercel /tmp
os.environ.setdefault("SSBT_DB_PATH", "/tmp/ssbt_shm.db")

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.database import init_db  # noqa: E402
from app.main import app  # noqa: E402

# Ensure tables and simulated seed datasets exist on serverless cold start
init_db()
