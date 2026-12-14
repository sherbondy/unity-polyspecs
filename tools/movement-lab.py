"""Verify selected motion components against the public pins and stage private test inputs."""
from argparse import ArgumentParser
from hashlib import sha256
import json
from upstream import ROOT, PINS, location, git


def stage(check):
    lab = ROOT / ".work/SampleLab"
    if lab.resolve() != lab or not (lab / "ProjectSettings/ProjectVersion.txt").is_file():
        raise ValueError("Use a private SampleLab Unity project.")
    dest = lab / "Assets/MotionLab"
    contents = {}
    sources = json.loads((ROOT / "Validation/movement.lock.json").read_text())
    for name, paths in sources.items():
        root = location(name)
        if git(root, "rev-parse", "HEAD") != PINS[name]:
            raise ValueError("Run tools/upstream.py with the locked inputs.")
        for rel, digest in paths.items():
            script = root / rel
            if script.resolve() != script or not script.resolve().is_relative_to(root) or script.suffix != ".cs":
                raise ValueError("Unexpected path")
            if script.name in contents or sha256(script.read_bytes()).hexdigest() != digest:
                raise ValueError("Review the pin and digest of " + script.name)
            contents[script.name] = script.read_bytes()
    for own in ("MotionInput.cs", "MotionRecording.cs"):
        contents[own] = (ROOT / "Validation/Runtime" / own).read_bytes()
    for file in dest.rglob("*.cs"):
        if file.resolve() != file or file.parent != dest or file.name not in contents:
            raise ValueError("Use a clean MotionLab folder.")
        if file.name not in {"MotionInput.cs", "MotionRecording.cs"} and file.read_bytes() != contents[file.name]:
            raise ValueError("Unexpected change in " + file.name)
    if not check:
        if dest.resolve() != dest:
            raise ValueError("Unexpected lab path")
        dest.mkdir(exist_ok=True)
        for name, value in contents.items():
            out = dest / name
            if out.resolve() != out:
                raise ValueError("Unexpected script location")
            if not out.exists() or out.read_bytes() != value:
                out.write_bytes(value)
    for name, value in contents.items():
        if (dest / name).read_bytes() != value:
            raise ValueError("Restage " + name)
    print(len(contents)-2, "original components and two test drivers verified.")


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    stage(parser.parse_args().check)
