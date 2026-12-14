"""Fetch only pinned public ZIPs and compare their bytes against the release index."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from pathlib import Path
import json
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
history = json.loads((ROOT / "docs/dist/downloads/history.json").read_text())
targets = [r[k] for r in history for k in ("sdk", "arcade") if k in r and r[k]["url"].startswith("https:")]


def verify(item):
    url = item["url"]
    if not re.fullmatch(r"https://raw\.githubusercontent\.com/sherbondy/unity-polyspecs/[a-f0-9]{40}/docs/releases/polyspecs-(arcade-)?\d+\.\d+\.\d+\.zip", url):
        raise ValueError("Unexpected public URL " + url)
    raw = subprocess.check_output(["curl", "-q", "--proto", "=https", "-fsS", "--max-time", "90", "--retry", "2", url])
    if len(raw) != item["bytes"] or sha256(raw).hexdigest() != item["sha256"]:
        raise ValueError("Downloaded file differs from its recorded digest " + item["file"])


with ThreadPoolExecutor(max_workers=3) as pool:
    list(pool.map(verify, targets))
print("Verified", len(targets), "anonymous GitHub downloads and SHA-256 values")
