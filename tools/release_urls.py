"""Resolve versioned PolySpecs downloads for both website and offline manual."""
import re


REPO = "sherbondy/unity-polyspecs"


def earlier_zip(version, name, record):
    """Archive commits land one version later. Use the release until then."""
    if not re.fullmatch(r"\d+\.\d+\.\d+", version) or name not in (
        f"polyspecs-{version}.zip", f"polyspecs-arcade-{version}.zip"
    ):
        raise ValueError("Unknown release ZIP")
    if "archive" in record:
        ref = record["archive"]
        if not re.fullmatch("[0-9a-f]{40}", ref):
            raise ValueError("Unpinned archive")
        return f"https://raw.githubusercontent.com/{REPO}/{ref}/docs/releases/{name}"
    if not re.fullmatch("[0-9a-f]{40}", record.get("source", "")):
        raise ValueError("Missing source commit for previous release")
    return f"https://github.com/{REPO}/releases/download/v{version}/{name}"
