"""Verify a local AR Foundation Samples checkout and stage a private sensor lab."""
from argparse import ArgumentParser
from hashlib import sha256
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VALIDATION = ROOT / "Validation"
LOCK = json.loads((VALIDATION / "surfaces.lock.json").read_bytes())
LABS = (".work/Unity67/World", ".work/Unity67/Playground", ".work/SampleLab")


def collect(project, source):
    """Use original bytes, including InputActionReference GUIDs and the upstream license."""
    if not source.is_dir() or source.resolve() != source:
        raise ValueError("Choose the root of the pinned AR Foundation Samples checkout.")
    target = project / "Assets/AR-Checks"
    files = {}
    for key, expected in LOCK["files"].items():
        path = source / key
        out = target / "Original" / path.name
        if (path.resolve() != path or not path.is_relative_to(source)
                or not path.is_file() or out in files or ".." in path.parts):
            raise ValueError("Check the source path " + key)
        data = path.read_bytes()
        if sha256(data).hexdigest() != expected:
            raise ValueError("Expected original bytes at " + key + " in " + LOCK["revision"])
        files[out] = data
    for folder, entry, output in (
        ("Runtime", "AnchorCycle.cs", target),
        ("Runtime", "SurfaceReadback.cs", target),
        ("Runtime", "SurfaceMemory.cs", target / "Layouts"),
        ("Runtime", "SurfaceMemory.asmdef", target / "Layouts"),
        ("Editor", "ARPlacementTrials.cs", project / "AgentScripts"),
        ("Interop", "AnchorCycleTrace.js", project / "Inputs"),
        ("Interop", "ARTableTrace.js", project / "Inputs"),
    ):
        files[output / entry] = (VALIDATION / folder / entry).read_bytes()
    return files


def stage(project, source, check):
    if (project.resolve() != project or not (project / "ProjectSettings/ProjectVersion.txt").is_file()
            or not (project / "Packages/manifest.json").is_file()):
        raise ValueError("Prepare the private Unity project first.")
    if not check and (project / "Temp/UnityLockfile").exists():
        raise ValueError("Close Unity before staging the sensor lab.")
    manifest = json.loads((project / "Packages/manifest.json").read_bytes())
    if manifest["dependencies"].get("com.unity.xr.arfoundation") != "6.7.1":
        raise ValueError("Use com.unity.xr.arfoundation 6.7.1 in this private test project.")
    files = collect(project, source)
    pending = []
    for dest, expected in files.items():
        if dest.resolve() != dest or dest.is_symlink():
            raise ValueError("Linked destination " + str(dest))
        if not dest.exists() and not check:
            pending.append((dest, expected))
        elif not dest.is_file() or dest.read_bytes() != expected:
            raise ValueError("Check the staged file " + str(dest))
    for dest, data in pending:
        dest.parent.mkdir(parents=True, exist_ok=True)
        with dest.open("xb") as f:
            f.write(data)
    print(len(files), "matched files in", project.relative_to(ROOT) if project.is_relative_to(ROOT) else project.name)


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("checkout", type=Path, help=LOCK["repo"] + " at " + LOCK["revision"])
    parser.add_argument("--project", choices=LABS, default=LABS[0])
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    stage(ROOT / args.project, args.checkout.expanduser().absolute(), args.check)
