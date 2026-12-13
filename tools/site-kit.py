"""Assemble only public, reproducibly packed PolySpecs Unity packages for the manual."""
from pathlib import Path
from hashlib import sha256
import json
import zipfile
import shutil
import sys

sys.dont_write_bytecode = True
from starter import bundle as bundle_starter

ROOT = Path(__file__).resolve().parents[1]
site = ROOT / "docs" / "dist" / "downloads"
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
        output.writestr(info, path.read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
digest = sha256(bundle.read_bytes()).hexdigest()
checksums = f"{digest}  {bundle.name}\n" + (source / "SHA256SUMS").read_text()
starter = bundle_starter(site, release, packages)
checksums += f"{starter['sha256']}  {starter['file']}\n"
# Retain the exact, already published zip and tarballs. Never re-pack or
# overwrite a versioned URL when its build tools or manual have changed.
previous = json.loads((ROOT / "docs" / "releases" / "archives.json").read_text())
for version, expected in previous.items():
    if version == release or len(version.split('.')) != 3 or not all(part.isdigit() for part in version.split('.')):
        raise ValueError("Version collision or invalid archive")
    old = ROOT / "docs" / "releases" / f"polyspecs-{version}.zip"
    if old.is_symlink() or sha256(old.read_bytes()).hexdigest() != expected:
        raise ValueError("Unexpected published SDK archive")
    shutil.copyfile(old, site / old.name)
    checksums += f"{expected}  {old.name}\n"
    with zipfile.ZipFile(old) as released:
        sums = {line.split()[1]: line.split()[0] for line in released.read("SHA256SUMS").decode().splitlines()}
        for package in packages:
            name = f"{package['name']}-{version}.tgz"
            payload = released.read(name)
            if sha256(payload).hexdigest() != sums[name]:
                raise ValueError("Unexpected archived package")
            (site / name).write_bytes(payload)
            checksums += f"{sums[name]}  {name}\n"
for version, expected in json.loads((ROOT / "docs" / "releases" / "starters.json").read_text()).items():
    if version not in previous:
        raise ValueError("Missing SDK for archived starter")
    old = ROOT / "docs" / "releases" / f"polyspecs-arcade-{version}.zip"
    if old.is_symlink() or sha256(old.read_bytes()).hexdigest() != expected:
        raise ValueError("Unexpected archived starter")
    shutil.copyfile(old, site / old.name)
    checksums += f"{expected}  {old.name}\n"
(site / 'SHA256SUMS.txt').write_text(checksums)
(site / 'packages.json').write_text(json.dumps(dict(version=release, bundle=bundle.name, bytes=bundle.stat().st_size,
                                             sha256=digest, packages=packages, starter=starter), indent=2) + "\n")
print("Published assets staged", bundle.name, bundle.stat().st_size)
