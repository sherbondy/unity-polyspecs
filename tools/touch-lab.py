"""Stage five pinned Unity input sample scripts for a local Unity test project.

Keep the sample sources and test builds private and observe each upstream
license. Run this after fetching both repositories with tools/upstream.py.
"""
import argparse
from hashlib import sha256
import json
from pathlib import Path
from upstream import PINS, ROOT, git, location

base = "ExternalSampleProjects/InputDeviceTester/Assets/InputDeviceTester/Scripts/"
sources = {
    "Unity-Technologies/InputSystem": {
        base+"InputDebugInfo.cs": "f019c3057f637421c4b6783074fae65518b0387a13a8fbef534327a4d8952eea",
        base+"TouchDebugInfo.cs": "52156d36575263e020cb92ed1cf2dbeeaf008782abbc540e53f134a1ade91a69",
        base+"Input/TouchOldInput.cs": "1613d069cc0165e8274fbb2328f873ab4880969c3b92bb9f47af7df60d92a532",
        base+"Input/TouchISX.cs": "f4a103c20bec624592101efd12a88391ba82c5307ceb56bdadfaf01f9a3f5b12",
    },
    "Unity-Technologies/Unity-Atrio-Demo": {
        "Assets/Scripts/TouchControlsVisibility.cs": "e300c7d575bd357f0967febf2e70be579fee55b62d9104cb1ed144cc2d8f1c0d"
    }
}


def stage(check):
    lab = ROOT / ".work" / "SampleLab"
    dest = lab / "Assets" / "TouchLab"
    if not (lab / "ProjectSettings/ProjectVersion.txt").is_file() or dest.resolve() != dest:
        raise ValueError("Use a disposable SampleLab project with a real Assets directory.")
    payload = {}
    for name, files in sources.items():
        source = location(name)
        if git(source, "rev-parse", "HEAD") != PINS[name]:
            raise ValueError("Unexpected checkout " + name)
        for rel, expected in files.items():
            src = source / rel
            out = dest / src.name
            if src.resolve() != src or out.resolve() != out:
                raise ValueError("Refusing links")
            data = src.read_bytes()
            if sha256(data).hexdigest() != expected:
                raise ValueError("Source mismatch " + rel)
            if out.exists() and out.read_bytes() != data:
                raise ValueError("Destination already contains a different file " + out.name)
            payload[out] = data
    if not check:
        dest.mkdir(exist_ok=True)
        for out, data in payload.items():
            if not out.exists():
                out.write_bytes(data)
        inputs = lab / "Inputs"
        if inputs.resolve() != inputs:
            raise ValueError("Unexpected input directory")
        inputs.mkdir(exist_ok=True)
        path = inputs / "touch-sources.json"
        if path.is_symlink():
            raise ValueError("Invalid destination")
        path.write_text(json.dumps(sources))
    if any(out.read_bytes() != data for out, data in payload.items()):
        raise ValueError("Inspect local changes in SampleLab")
    print(f"Verified {len(payload)} unchanged Unity input scripts.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    stage(parser.parse_args().check)
