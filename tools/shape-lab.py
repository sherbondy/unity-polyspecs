"""Check the pinned PICO script, then stage a private procedural mesh test."""
import argparse
from hashlib import sha256
from upstream import PINS, ROOT, git, location

NAME = "Pico-Developer/Unity-Spatial-Samples-ForProjectSwan"
SOURCE = "Assets/Scripts/UI/MeshGenerator.cs"
DIGEST = "361bba2a4d71f6c77e7dab0188d2bc5a0d29392adde37e08cc5e54c9708ba86f"


def stage(check):
    lab = ROOT / ".work/SampleLab"
    src = location(NAME)
    if git(src, "rev-parse", "HEAD") != PINS[NAME]:
        raise ValueError("Unexpected PICO checkout")
    if not (lab / "ProjectSettings/ProjectVersion.txt").is_file():
        raise ValueError("Use a private SampleLab project")
    dest = lab / "Assets/ShapeLab"
    copies = [(src / SOURCE, dest / "MeshGenerator.cs"),
              (ROOT / "Validation/Runtime/ShapeWorkshop.cs", dest / "ShapeWorkshop.cs"),
              (ROOT / "Validation/Interop/ShapeWorkshop.js", lab / "Inputs/ShapeWorkshop.js")]
    for original, target in copies:
        if original.resolve() != original or target.resolve() != target:
            raise ValueError("Unexpected link")
        if target.name == "MeshGenerator.cs" and (sha256(original.read_bytes()).hexdigest() != DIGEST or
                (target.exists() and target.read_bytes() != original.read_bytes())):
            raise ValueError("MeshGenerator must match the reviewed revision")
        if not original.is_file():
            raise ValueError(original.name)
    for original, target in copies:
        data = original.read_bytes()
        if not check:
            target.parent.mkdir(exist_ok=True)
            if not target.exists() or target.read_bytes() != data:
                target.write_bytes(data)
        if target.read_bytes() != data:
            raise ValueError(target.name)
    print("Verified pinned PICO MeshGenerator and local shape probe.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    stage(parser.parse_args().check)
