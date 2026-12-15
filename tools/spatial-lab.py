"""Validate and link the caller's PICO Spatial UI checkout in a disposable lab."""
import argparse
from hashlib import sha256
import json
import os
import shutil
import tempfile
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
        # The Area prefab and the UI use different materials named White.
        # Keep each asset and its metadata together in the same directory.
        folder = LOCK["folders"].get(name.removesuffix(".meta"), "")
        if folder and (not folder.isalnum() or not folder.isascii()):
            raise ValueError("Unexpected test folder")
        dest = Path(folder) / source.name
        if (not name.startswith("Assets/") or not source.is_file() or source.resolve() != source or
                dest in names or sha256(source.read_bytes()).hexdigest() != digest):
            raise ValueError("Use the pinned checkout. Unexpected file " + name)
        names[dest] = source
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
    if not check and (LAB / "Temp/UnityLockfile").exists():
        raise ValueError("Close the test project before linking source assets.")

    def matches(path, source):
        # A Unity import may add platform texture defaults. Never write
        # these to the checkout. Only accept a reviewed local import.
        if path.read_bytes() == source.read_bytes():
            return True
        if path.suffix != ".meta" or not source.is_relative_to(root):
            return False
        reviewed = LOCK["imports"].get(source.relative_to(root).as_posix())
        return reviewed and sha256(path.read_bytes()).hexdigest() == reviewed

    for path, source in links + copies:
        if path.parent.resolve()!=path.parent or not source.is_file():
            raise ValueError("Unexpected project path")
        if path.is_symlink():
            if (path,source) not in links or path.resolve()!=source or (check and path.suffix==".meta"):
                raise ValueError("Unexpected symlink in test project")
        elif path.exists() and (not path.is_file() or not matches(path,source)):
            raise ValueError("Conflicting file in lab " + path.name)
    for path, source in links + copies:
        if not check and path.suffix == ".meta" and (path.is_symlink() or not path.exists()):
            path.parent.mkdir(parents=True, exist_ok=True)
            # Migrate a previous verified link atomically. Preserve the
            # complete upstream metadata and let Unity upgrade its own copy.
            with tempfile.TemporaryDirectory(dir=LAB) as scratch:
                local = Path(scratch) / path.name
                shutil.copyfile(source, local)
                os.replace(local, path)
        elif not check and not path.exists():
            path.parent.mkdir(parents=True,exist_ok=True)
            if (path,source) in links:
                path.symlink_to(os.path.relpath(source,path.parent))
            else:
                path.write_bytes(source.read_bytes())
        if not path.exists() or not matches(path,source):
            raise ValueError("Unexpected lab file "+path.name)
    print("Verified",len(links),"pinned inputs and",len(copies),"test files.")


if __name__=="__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project",type=Path,help="Local Unity project at the revision in Validation/room.lock.json")
    parser.add_argument("--check",action="store_true",help="Verify only, without staging")
    args=parser.parse_args()
    stage(args.project.resolve(),args.check)
