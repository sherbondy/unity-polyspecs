"""Validate and link the caller's PICO Spatial UI checkout in a disposable lab."""
import argparse
from hashlib import sha256
import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LAB = ROOT / ".work/SampleLab"
LOCK = json.loads((ROOT / "Validation/room.lock.json").read_bytes())


def verify(root):
    """Check every original and import GUID, without running upstream code."""
    if not root.is_dir() or root.resolve() != root:
        raise ValueError("Select a local checkout directory")
    names = {}
    for name, digest in LOCK["files"].items():
        source = root / name
        if (not name.startswith("Assets/") or not source.is_file() or source.resolve() != source or
                source.name in names or sha256(source.read_bytes()).hexdigest() != digest):
            raise ValueError("Use the pinned checkout. Unexpected file " + name)
        names[source.name] = source
    return names


def stage(root, check):
    if not (LAB / "ProjectSettings/ProjectVersion.txt").is_file() or LAB.resolve() != LAB:
        raise ValueError("Use a private SampleLab project")
    room = LAB / "Assets/ControlsRoom"
    tests = LAB / "Assets/SpatialTests"
    names = verify(root)
    links = [(room / name, src) for name, src in names.items()]
    copies = []
    for group, folder, items in [
        ("Runtime",room,["PolySpecs.SpatialLab.asmdef","SpatialRoomPlacement.cs","SpatialTouchAdapter.cs"]),
        ("PlayMode",tests,["PolySpecs.SpatialTests.asmdef","SpatialRoomChecks.cs","SpatialRoomInput.cs"]),
        ("Interop",LAB / "Inputs",["SpatialTrace.js"])
    ]:
        copies.extend((folder / name, ROOT / "Validation" / group / name) for name in items)
    for path, source in links + copies:
        if path.parent.resolve()!=path.parent or not source.is_file():
            raise ValueError("Unexpected project path")
        if path.is_symlink():
            if (path,source) not in links or path.resolve()!=source:
                raise ValueError("Unexpected symlink in test project")
        elif path.exists() and (not path.is_file() or path.read_bytes()!=source.read_bytes()):
            raise ValueError("Conflicting file in lab " + path.name)
    for path, source in links + copies:
        if not check and not path.exists():
            path.parent.mkdir(parents=True,exist_ok=True)
            if (path,source) in links:
                path.symlink_to(os.path.relpath(source,path.parent))
            else:
                path.write_bytes(source.read_bytes())
        if not path.exists() or path.read_bytes()!=source.read_bytes():
            raise ValueError("Unexpected lab file "+path.name)
    print("Verified",len(links),"pinned inputs and",len(copies),"test files.")


if __name__=="__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project",type=Path,help="Local Unity project at the revision in Validation/room.lock.json")
    parser.add_argument("--check",action="store_true",help="Verify only, without staging")
    args=parser.parse_args()
    stage(args.project.resolve(),args.check)
