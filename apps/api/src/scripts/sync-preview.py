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
env = dict(os.environ, DATABASE_URL=url + ("&" if "?" in url else "?") + "connect_timeout=40", VERCEL_ENV="preview")
# Read the same visibility rules as the preview, even while local Docker is offline.
if len(sys.argv) > 2:
    if sys.argv[2] == "reconcile":
        draft = Path(sys.argv[3]).resolve(strict=True)
        if not draft.is_file() or draft.suffix.lower() != ".json":
            raise ValueError("Invalid draft")
        command = [sys.argv[1], "apps/web/dev/catalog-discover-untappd.mjs", "--public",
                   "--reuse-only", "--draft-file=" + str(draft)]
        sys.exit(subprocess.run(command, cwd=api.parents[1], env=env, timeout=300).returncode)
    if sys.argv[2] == "census":
        command = [sys.argv[1], "--import", "tsx", "src/scripts/untappd-queries.ts",
                   "--public", "--census", "--in-stock", "--compact"]
        result = subprocess.run(command, cwd=api, env=env, capture_output=True, check=True, timeout=100)
        import json
        print("census", len(json.loads(result.stdout)))
        sys.exit(0)
    if sys.argv[2] != "ratings":
        raise ValueError("Invalid mode")
    args = [sys.argv[1], "apps/web/dev/catalog-discover-untappd.mjs", "--public", "--retry-unreported", "--metadata-limit=100"]
    draft = folder.parent / "RotaDaCerveja" / "untappd-rascunho-recuperacao.json"
    if draft.is_file():
        args.append("--draft-file=" + str(draft))
    sys.exit(subprocess.run(args, cwd=api.parents[1], env=env).returncode)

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
