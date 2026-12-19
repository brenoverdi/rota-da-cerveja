"""Publish after an existing collector succeeds, using only the Windows account's encrypted Neon URL."""
from pathlib import Path
import os
import subprocess
import sys
import time
from datetime import datetime, timezone
import win32crypt

folder = Path(os.environ["LOCALAPPDATA"]) / "RotaVercel"
secret = folder / "preview-db.dpapi"
api = Path(__file__).resolve().parents[2]
url = win32crypt.CryptUnprotectData(bytes.fromhex(secret.read_text().strip()), None, None, None, 0)[1].decode("utf-16-le")
env = dict(os.environ, DATABASE_URL=url, VERCEL_ENV="preview")
for attempt in range(3):
    with (folder / "sync.log").open("a", encoding="utf-8") as log:
        print(datetime.now(timezone.utc).isoformat(), "attempt", attempt+1, file=log, flush=True)
        result = subprocess.run([sys.argv[1], "--import", "tsx", "src/scripts/publish-catalog.cjs"],
                                cwd=api, env=env, stdout=log, stderr=log, timeout=300)
    if result.returncode == 0:
        break
    if attempt < 2:
        time.sleep(30)
sys.exit(result.returncode)
