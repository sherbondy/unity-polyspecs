"""Stage only the individual, reviewed, hash-locked behaviours in the disposable lab.

No vendor project is opened. No source, generated script or binary derived from a
vendor is included in the PolySpecs packages, documentation site or sample Lenses.
Read and accept the upstream terms where applicable before staging them locally.
"""
from argparse import ArgumentParser
from hashlib import sha256
import json
from pathlib import Path
from upstream import ROOT, PINS, location, git

LAB = ROOT / ".work" / "SampleLab"
SOURCES = ROOT / "Validation" / "behaviours.lock.json"
DEST = LAB / "Assets" / "BehaviourLab"

def prepare(check):
    if not (LAB / "ProjectSettings" / "ProjectVersion.txt").exists():
        raise RuntimeError("Create a clean SampleLab using Unity first.")
    if not DEST.resolve().is_relative_to((ROOT / ".work").resolve()):
        raise RuntimeError("Bad staging path")
    entries=json.loads(SOURCES.read_text())
    payloads = {}
    for entry in entries:
        repo=entry["project"]
        revision=entry["revision"]
        if PINS.get(repo)!=revision:
            raise RuntimeError("Project and source pins differ. Re-review required.")
        root=location(repo)
        path=root / entry["path"]
        if path.suffix!=".cs" or not path.resolve().is_relative_to(root.resolve()) or path.is_symlink():
            raise RuntimeError(f"Unexpected source {path}")
        data = path.read_bytes()
        if sha256(data).hexdigest()!=entry["sha256"] or git(root,"rev-parse","HEAD")!=revision:
            raise RuntimeError(f"Pinned source mismatch {path}")
        if path.name in payloads or path.stem!=entry['type'].split('.')[-1]:
            raise RuntimeError("Duplicate file or unexpected type")
        payloads[path.name] = data
    for name in ("TrajectoryRecorder", "SampleStimulus"):
        file = ROOT / "Validation" / "Runtime" / (name+".cs")
        payloads[file.name]=file.read_bytes()
    for old in DEST.rglob("*.cs"):
        if old.name not in payloads or old.parent!=DEST:
            raise RuntimeError(f"Unexpected lab source {old}. Use a fresh lab.")
    if not check:
        DEST.mkdir(parents=True,exist_ok=True)
        (LAB / "Inputs").mkdir(exist_ok=True)
        (LAB / "Inputs" / SOURCES.name).write_bytes(SOURCES.read_bytes())
        trace=ROOT / "Validation" / "Interop" / "TrajectoryTrace.js"
        (LAB / "Inputs" / trace.name).write_bytes(trace.read_bytes())
    for name,data in payloads.items():
        out=DEST / name
        if out.is_symlink():
            raise RuntimeError("Unexpected lab symlink")
        if not check and (not out.exists() or name in ("TrajectoryRecorder.cs", "SampleStimulus.cs")):
            out.write_bytes(data)
        if not out.is_file() or out.read_bytes()!=data:
            raise RuntimeError(f"Lab copy mismatch {name}. Decline the Unity API updater or use a clean lab.")
    print(f"{len(entries)} exact source hashes from {len(set(e['project'] for e in entries))} projects verified in SampleLab.")

if __name__ == "__main__":
    parser=ArgumentParser()
    parser.add_argument("--check",action="store_true",help="Require lab copies to already match the pinned sources.")
    prepare(parser.parse_args().check)
