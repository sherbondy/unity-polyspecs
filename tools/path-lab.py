"""Stage two reviewed, unchanged VFX scripts in the private Unity test project."""
import argparse
from hashlib import sha256
from upstream import PINS, ROOT, git, location

PROJECT = "Unity-Technologies/Unity-Atrio-Demo"
SCRIPTS = {
    "VfxFollowPath.cs": "142b8876e7529dc24001c2c77e029d21766ba4557648169e698764ca9c3e206b",
    "VfxFollowPathRelay.cs": "7a2f631768748401872077c372cb479ac8f7c50372f8168d4854879f0f80ce4d"
}


def stage(check):
    lab = ROOT / ".work/SampleLab"
    src = location(PROJECT)
    if git(src, "rev-parse", "HEAD") != PINS[PROJECT]:
        raise ValueError("Unexpected Atrio checkout")
    if not (lab / "ProjectSettings/ProjectVersion.txt").is_file():
        raise ValueError("Use a private SampleLab project")
    dest = lab / "Assets/PathLab"
    copies = []
    for filename, digest in SCRIPTS.items():
        source = src / "Assets/VFX/Scripts" / filename
        target = dest / filename
        if source.resolve() != source or target.resolve() != target:
            raise ValueError("Unexpected link")
        data = source.read_bytes()
        if sha256(data).hexdigest() != digest or (target.exists() and target.read_bytes() != data):
            raise ValueError("Only use the reviewed source for " + filename)
        copies.append((target, data))
    for filename in ("PathSequence.cs", "PathRecording.cs"):
        driver = dest / filename
        if driver.resolve() != driver:
            raise ValueError("Unexpected link")
        copies.append((driver, (ROOT / "Validation/Runtime" / filename).read_bytes()))
    if not check:
        dest.mkdir(exist_ok=True)
    for target, data in copies:
        if not check and (not target.exists() or target.name not in SCRIPTS and target.read_bytes() != data):
            target.write_bytes(data)
        if target.read_bytes() != data:
            raise ValueError(target.name)
    print("Checked both original path scripts against the pinned Unity sample.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    stage(parser.parse_args().check)
