"""Prepare a private Unity 6.7 project for the optional Tide Bell package test.

Run python3 -B tools/pack.py first. With --embedded, copy the package sources
into a separate project. Use the same flag for verification and test staging. Reuse
the closed primary project for AR Foundation tests with tools/surface-lab.py.
"""
from argparse import ArgumentParser
from hashlib import sha256
import json
from pathlib import Path
import shutil
import tarfile
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "Playground"
LAB = ROOT / ".work/Unity67/World"
EMBEDDED = ROOT / ".work/Unity67/Board"
ARCHIVE = ROOT / "Builds/Unity"
CHECKS = ROOT / "Validation"


def read(path):
    if path.resolve() != path or not path.is_file():
        raise ValueError("Expected a local file " + str(path))
    return path.read_bytes()


def manifest(embedded=False):
    data = json.loads(read(PUBLIC / "Packages/manifest.json"))
    deps = data["dependencies"]
    deps["com.unity.xr.arfoundation"] = "6.7.1"
    names = ["com.polyspecs." + name for name in ("bridge", "xr", "samples")]
    packages = json.loads(read(ARCHIVE / "packages.json"))
    if [r["name"] for r in packages] != names:
        raise ValueError("Expected all three SDK packages in order")
    versions = set()
    for item in packages:
        name = item["name"]
        version = json.loads(read(PUBLIC / "Packages" / name / "package.json"))["version"]
        versions.add(version)
        file = name + "-" + version + ".tgz"
        src = ARCHIVE / file
        if (file != item["file"] or src.name != file or
                sha256(read(src)).hexdigest() != item["sha256"]):
            raise ValueError("Pack the current SDK before running the sample")
        if not embedded:
            deps[name] = "file:" + src.as_posix()
    if len(versions) != 1:
        raise ValueError("Use matching releases")
    return data


def verify_cache(lab, package):
    # A local tarball can change without a change in its file URL. Match
    # the installed payload, including Samples~, before accepting a run.
    name = package["name"]
    candidates = list((lab / "Library/PackageCache").glob(name + "@*"))
    if len(candidates) != 1:
        raise ValueError("Expected a single installed copy of " + name)
    cache = candidates[0]
    with tarfile.open(ARCHIVE / package["file"], "r:gz") as source:
        for member in source:
            if not member.isfile():
                continue
            relative = Path(member.name).relative_to("package")
            if ".." in relative.parts:
                raise ValueError("Unexpected package entry")
            with source.extractfile(member) as stream:
                if read(cache / relative) != stream.read():
                    raise ValueError("Package cache differs from archive for " + name + "/" + str(relative))


def validate(lab):
    project = json.loads(read(lab / "Packages/manifest.json"))
    embedded = lab == EMBEDDED
    if project != manifest(embedded):
        raise ValueError("The lab does not reference this SDK")
    lock = json.loads(read(lab / "Packages/packages-lock.json"))["dependencies"]
    for package in json.loads(read(ARCHIVE / "packages.json")):
        name = package["name"]
        entry = lock[name]
        if embedded:
            if entry["source"] != "embedded" or entry["version"] != "file:" + name:
                raise ValueError("Expected an embedded package for " + name)
            source = PUBLIC / "Packages" / name
            for file in source.rglob("*"):
                if file.is_file() and read(lab / "Packages" / name / file.relative_to(source)) != read(file):
                    raise ValueError("Embedded package differs from " + str(file))
        elif entry["source"] != "local-tarball" or entry["version"] != project["dependencies"][name]:
            raise ValueError("Check the package source for " + name)
        else:
            verify_cache(lab, package)
    source = PUBLIC / "Packages/com.polyspecs.samples"
    version = json.loads(read(source / "package.json"))["version"]
    dest = lab / "Assets/Samples/PolySpecs Arcade" / version / "Tide Bell"
    for file in (source / "Samples~/TideBell").iterdir():
        if file.suffix != ".meta" and read(dest / file.name) != read(file):
            raise ValueError("Imported sample differs from " + file.name)
    return dest


def stage_tests(lab):
    dest = validate(lab)
    print("Matched all files in", dest.relative_to(lab))
    if (lab / "Temp/UnityLockfile").exists():
        raise ValueError("Close Unity before staging test files")
    pairs = []
    for src in sorted((CHECKS / "TideBellTests").iterdir()):
        out = lab / "Assets/TideBellTests" / src.name
        if out.resolve() != out or (out.exists() and read(out) != read(src)):
            raise ValueError("Check the test destination " + str(out))
        pairs.append((out, read(src)))
    for out, data in pairs:
        if not out.exists():
            out.parent.mkdir(parents=True, exist_ok=True)
            with out.open("xb") as file:
                file.write(data)


def create(lab):
    # Never overlay an existing Editor project or use its Assets tree as
    # scratch space. Source files come only from the SDK and this checkout.
    if lab.exists() or lab.resolve() != lab:
        raise ValueError("Expected a new private project at " + str(lab))
    data = manifest(lab == EMBEDDED)
    lab.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=lab.parent) as stage:
        folder = Path(stage) / lab.name
        (folder / "Packages").mkdir(parents=True)
        (folder / "Packages/manifest.json").write_text(json.dumps(data, indent=2) + "\n")
        copies = ["ProjectSettings", "Assets/Settings"]
        if lab == EMBEDDED:
            copies.extend("Packages/" + r["name"] for r in json.loads(read(ARCHIVE / "packages.json")))
        for relative in copies:
            src = PUBLIC / relative
            for path in src.rglob("*"):
                if path.is_symlink():
                    raise ValueError("Linked settings " + str(path))
            shutil.copytree(src, folder / relative)
        (folder / "Assets/Settings.meta").write_bytes(read(PUBLIC / "Assets/Settings.meta"))
        for subdir in ("Inputs", "AgentScripts"):
            (folder / subdir).mkdir()
        for name in ("TideBellImport.cs", "TideBellTrials.cs"):
            (folder / "AgentScripts" / name).write_bytes(read(CHECKS / "Editor" / name))
        (folder / "Inputs/TideBellTrace.js").write_bytes(read(CHECKS / "Interop/TideBellTrace.js"))
        if lab.exists() or lab.is_symlink():
            raise ValueError("A project has appeared at " + str(lab))
        folder.rename(lab)
    print("Prepared", lab.relative_to(ROOT))


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--embedded", action="store_true", help="Use embedded packages in a separate Board project")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--stage-tests", action="store_true", help="Stage the Play Mode checks after importing the sample")
    mode.add_argument("--verify", action="store_true", help="Compare Unity's imported sample to its source")
    options = parser.parse_args()
    project = EMBEDDED if options.embedded else LAB
    if options.verify:
        print("Matched all files in", validate(project).relative_to(project))
    elif options.stage_tests:
        stage_tests(project)
    else:
        create(project)
