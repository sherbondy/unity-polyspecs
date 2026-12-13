"""Assemble only public, reproducibly packed PolySpecs Unity packages for the manual."""
from pathlib import Path
from hashlib import sha256
import json
import zipfile
import shutil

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
(site / 'SHA256SUMS.txt').write_text(f"{digest}  {bundle.name}\n" + (source / "SHA256SUMS").read_text())
(site / 'packages.json').write_text(json.dumps(dict(version=release, bundle=bundle.name, bytes=bundle.stat().st_size,
                                             sha256=digest, packages=packages), indent=2) + "\n")
print("Published assets staged", bundle.name, bundle.stat().st_size)
