"""Fetch only pinned public ZIPs and versioned release tarballs for comparison with the release index."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from pathlib import Path
import json
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
history = json.loads((ROOT / "docs/dist/downloads/history.json").read_text())
targets = [r[k] for r in history for k in ("sdk", "arcade") if k in r and r[k]["url"].startswith("https:")]
targets.extend(p for r in history for p in r.get("packages", []))


def verify(item):
    url = item["url"]
    release = re.fullmatch(r"https://github\.com/sherbondy/unity-polyspecs/releases/download/v(\d+\.\d+\.\d+)/com\.polyspecs\.(bridge|xr|samples)-\1\.tgz", url)
    tagged_zip = re.fullmatch(r"https://github\.com/sherbondy/unity-polyspecs/releases/download/v(\d+\.\d+\.\d+)/polyspecs-(?:arcade-)?\1\.zip", url)
    if not release and not tagged_zip and not re.fullmatch(r"https://raw\.githubusercontent\.com/sherbondy/unity-polyspecs/[a-f0-9]{40}/docs/releases/polyspecs-(arcade-)?\d+\.\d+\.\d+\.zip", url):
        raise ValueError("Unexpected public URL " + url)
    if url.rsplit("/", 1)[-1] != item["file"]:
        raise ValueError("Download name differs from release index")
    raw = subprocess.check_output(["curl", "-q", "--proto", "=https", "--proto-redir", "=https", "-fsSL", "--max-time", "90", "--retry", "2", url])
    if len(raw) != item["bytes"] or sha256(raw).hexdigest() != item["sha256"]:
        raise ValueError("Downloaded file differs from its recorded digest " + item["file"])


with ThreadPoolExecutor(max_workers=3) as pool:
    list(pool.map(verify, targets))
print("Verified", len(targets), "anonymous GitHub downloads and SHA-256 values")
