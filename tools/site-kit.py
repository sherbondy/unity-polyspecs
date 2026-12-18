"""Assemble only public, reproducibly packed PolySpecs Unity packages for the manual."""
from pathlib import Path
from hashlib import sha256
import json
import zipfile
import shutil
import sys
import re

sys.dont_write_bytecode = True
from starter import bundle as bundle_starter, guide

ROOT = Path(__file__).resolve().parents[1]
output = ROOT / "docs" / "dist"
if len(sys.argv) > 1:
    if len(sys.argv) != 3 or sys.argv[1] != "--stage":
        raise SystemExit("Use --stage with the folder created by docs/build.mjs")
    output = Path(sys.argv[2]).absolute()
    if (output.resolve() != output or output.parent.parent != ROOT / "docs" or
            not re.fullmatch(r"\.site-build-[a-zA-Z0-9]{6}", output.parent.name) or
            not output.parent.is_dir() or output.name != "next" or output.exists()):
        raise SystemExit("Expected a fresh documentation build directory")
site = output / "downloads"
site.mkdir(parents=True, exist_ok=True)
source = ROOT / "Builds" / "Unity"
packages = json.loads((source / "packages.json").read_text())
assert [p['name'] for p in packages] == ["com.polyspecs.bridge", "com.polyspecs.xr", "com.polyspecs.samples"]
release = packages[0]["version"]
bundle = site / ("polyspecs-" + release + ".zip")
files = {"LICENSE": ROOT / "LICENSE", "THIRD_PARTY_NOTICES.md": ROOT / "THIRD_PARTY_NOTICES.md",
         "SECURITY.md": ROOT / "SECURITY.md", "README.md": ROOT / "Manual" / "Install.md",
         "SHA256SUMS": source / "SHA256SUMS"}
for package in packages:
    name = package["file"]
    if name != f"{package['name']}-{release}.tgz" or Path(name).name != name:
        raise ValueError("Unexpected filename")
    path = source / name
    if path.is_symlink() or sha256(path.read_bytes()).hexdigest() != package["sha256"]:
        raise ValueError("Rebuild the UPM archives")
    files[name] = path
    shutil.copyfile(path, site / name)
with zipfile.ZipFile(bundle, "w") as output:
    for name, path in files.items():
        info = zipfile.ZipInfo(name)
        info.external_attr = 0o100644 << 16
        info.create_system = 3
        data = guide("Install", release) if name == "README.md" else path.read_bytes()
        output.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
releases = ROOT / "docs" / "releases"
previous = json.loads((releases / "archives.json").read_text())
starters = json.loads((releases / "starters.json").read_text())
versions = json.loads((releases / "versions.json").read_text())


def locked(build, expected, readme):
    # Once published, even the readme in a ZIP is immutable. Require a new
    # release if code, assets or dependencies have changed under that version.
    if release in expected:
        old = releases / build.name
        if old.is_symlink() or sha256(old.read_bytes()).hexdigest() != expected[release]:
            raise ValueError("Invalid release lock for " + build.name)
        with zipfile.ZipFile(build) as current, zipfile.ZipFile(old) as saved:
            if current.namelist() != saved.namelist() or any(
                    current.read(name) != saved.read(name) for name in current.namelist() if name != readme):
                raise ValueError("Version already published, new version required for " + build.name)
        shutil.copyfile(old, build)
    return sha256(build.read_bytes()).hexdigest()


digest = locked(bundle, previous, "README.md")
checksums = f"{digest}  {bundle.name}\n" + (source / "SHA256SUMS").read_text()
starter = bundle_starter(site, release, packages)
project = site / starter['file']
starter.update(sha256=locked(project, starters, "PolySpecsArcade/README.md"), bytes=project.stat().st_size)
checksums += f"{starter['sha256']}  {starter['file']}\n"
# Keep recent SDK and Arcade ZIPs local. For others, point to the byte-identical
# GitHub file in a pinned commit, never to a moving branch or a repacked ZIP.
order = sorted(set(previous) | {release}, key=lambda v: tuple(map(int, v.split("."))), reverse=True)
if order[0] != release or set(order) != set(versions):
    raise ValueError("Update docs/releases/versions.json for this release")
# The site already published individual package URLs through 0.38. Keep
# those links available. New archive entries use GitHub release assets,
# while the current SDK and both newest ZIP pairs work without GitHub.
local_zips = set(order[:2])
remote_packages = {}
for version, expected in previous.items():
    if version == release:
        continue
    if len(version.split('.')) != 3 or not all(part.isdigit() for part in version.split('.')):
        raise ValueError("Version collision or invalid archive")
    old = ROOT / "docs" / "releases" / f"polyspecs-{version}.zip"
    if old.is_symlink() or sha256(old.read_bytes()).hexdigest() != expected:
        raise ValueError("Unexpected published SDK archive")
    if version in local_zips:
        shutil.copyfile(old, site / old.name)
    checksums += f"{expected}  {old.name}\n"
    with zipfile.ZipFile(old) as released:
        sums = {line.split()[1]: line.split()[0] for line in released.read("SHA256SUMS").decode().splitlines()}
        for package in packages:
            name = f"{package['name']}-{version}.tgz"
            payload = released.read(name)
            if sha256(payload).hexdigest() != sums[name]:
                raise ValueError("Unexpected archived package")
            if tuple(map(int, version.split("."))) <= (0, 38, 0):
                (site / name).write_bytes(payload)
            else:
                url = f"https://github.com/sherbondy/unity-polyspecs/releases/download/v{version}/{name}"
                remote_packages.setdefault(version, []).append(dict(
                    file=name, url=url, sha256=sums[name], bytes=len(payload)))
            checksums += f"{sums[name]}  {name}\n"
for version, expected in starters.items():
    if version == release:
        continue
    if version not in previous:
        raise ValueError("Missing SDK for archived starter")
    old = ROOT / "docs" / "releases" / f"polyspecs-arcade-{version}.zip"
    if old.is_symlink() or sha256(old.read_bytes()).hexdigest() != expected:
        raise ValueError("Unexpected archived starter")
    if version in local_zips:
        shutil.copyfile(old, site / old.name)
    checksums += f"{expected}  {old.name}\n"
def entry(name, remote=None):
    path = (releases if remote else site) / name
    url = "/downloads/" + name
    if remote:
        if len(remote) != 40 or any(c not in "abcdef0123456789" for c in remote):
            raise ValueError("Invalid release commit")
        url = f"https://raw.githubusercontent.com/sherbondy/unity-polyspecs/{remote}/docs/releases/{name}"
    return dict(file=name, url=url, bytes=path.stat().st_size, sha256=sha256(path.read_bytes()).hexdigest())


items = []
for version in order:
    record = versions[version]
    commit = None if version in local_zips else record['archive']
    item = dict(version=version, title=record["title"], sdk=entry(f"polyspecs-{version}.zip", commit))
    if version in starters or version == release:
        item["arcade"] = entry(f"polyspecs-arcade-{version}.zip", commit)
    if version in remote_packages:
        item["packages"] = remote_packages[version]
    items.append(item)
(site / "history.json").write_text(json.dumps(items, indent=2) + "\n")

# A source-only local scanner. The .NET SDK provides Roslyn, the reader
# provides a compiled Unity project, and the site receives no project data.
tool = site / "polyspecs-usage.zip"
with zipfile.ZipFile(tool, "w") as output:
    for name in ("LICENSE", "tools/usage.py", "tools/upstream.py", "tools/usage/Program.cs",
                 "tools/usage/Usage.csproj", "Validation/projects.lock.json", "Validation/usage.json",
                 "Playground/ProjectSettings/ProjectVersion.txt",
                 "Playground/Packages/com.polyspecs.bridge/Runtime~/bindings.json"):
        src = ROOT / name
        if src.is_symlink() or src.resolve() != src:
            raise ValueError("Unexpected file in the API inspector")
        info = zipfile.ZipInfo("PolySpecsUsage/" + name)
        info.external_attr = 0o100644 << 16
        info.create_system = 3
        output.writestr(info, src.read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    info = zipfile.ZipInfo("PolySpecsUsage/README.md")
    info.external_attr = 0o100644 << 16
    output.writestr(info, ("# PolySpecs API usage inspector " + release + "\n\n"
                           "Follow https://polyspecs.dev/usage/#scan-a-local-project to scan your own project. "
                           "To inspect the included results with just Python 3.10 or later, run "
                           "`python3 -B tools/usage.py --read Validation/usage.json --group-by-namespace` here.\n"))
checksums += f"{sha256(tool.read_bytes()).hexdigest()}  {tool.name}\n"
# Two original project files plus the MIT license. No URP sample sources.
grade = site / "harbor-grade.zip"
with zipfile.ZipFile(grade, "w") as output:
    for src in [ROOT / "LICENSE", ROOT / "Validation/Runtime/HarborGradeFeature.cs",
                ROOT / "Validation/Runtime/HarborGrade.shader"]:
        if src.resolve() != src:
            raise ValueError("Unexpected Harbor Grade input")
        info = zipfile.ZipInfo("HarborGrade/" + src.name)
        info.external_attr = 0o100644 << 16
        info.create_system = 3
        output.writestr(info, src.read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
checksums += f"{sha256(grade.read_bytes()).hexdigest()}  {grade.name}\n"
(site / 'SHA256SUMS.txt').write_text(checksums)
(site / 'packages.json').write_text(json.dumps(dict(version=release, bundle=bundle.name, bytes=bundle.stat().st_size,
                                             sha256=digest, packages=packages, starter=starter), indent=2) + "\n")
print("Published assets staged", bundle.name, bundle.stat().st_size)
