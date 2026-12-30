"""Package the reviewed Unity scenes and the exact released UPM source.

Do not publish a developer checkout, manager caches or a private player.
The scene and settings fingerprints are checked before every public build.
"""
from hashlib import sha256
from pathlib import Path, PurePosixPath
import io
import json
import re
import sys
import tarfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
PROJECT = ROOT / "Playground"
INDEX = ROOT / "tools" / "starter-files.json"
SAMPLES = json.loads((ROOT / "Validation" / "arcade.json").read_text())
BASE = "PolySpecsArcade/"
EXTENSIONS = {".anim", ".asset", ".controller", ".inputactions", ".json", ".mat", ".tss",
              ".meta", ".terrainlayer", ".physicsMaterial2D", ".png", ".txt", ".unity", ".wav"}
RESTRICTED = (b"-----BEGIN PRIVATE KEY", b".trycloudflare.com", b"/Users/", b'"pairingKey":"',
              b"POLYSPECS_LAN_KEY=", b"file:/", b"Bearer ", b"Authorization: Basic ")

def allow(name, data):
    # The URI parser recognizes the file scheme and constructs local game
    # URLs. These two tokens contain no host or path. Continue to reject
    # literal machine locations in this file as well as every other entry.
    checked = data
    if name == "Packages/com.polyspecs.bridge/Runtime~/webValues.js":
        checked = checked.replace(b"if(/^file:/i.test(raw)){", b"").replace(b"'file://'", b"")
    if any(marker in checked for marker in RESTRICTED) or b"file:/" in checked.lower():
        raise ValueError("Unexpected local data in " + name)
    if any(part.startswith(".") for part in PurePosixPath(name).parts) or name.startswith("/") or "\\" in name:
        raise ValueError("Unexpected name " + name)
    if name.endswith(".asset") and re.search(
        rb"^\s*[\w_]*(?:password|secret|token|key|projectid|organizationid|username|keystorename|keyaliasname):[ \t]*\S",
        data, re.I | re.M):
        raise ValueError("Review settings for " + name)

def validate_scenes(files, samples):
    """Match the reviewed scenes to the Unity build list before archiving."""
    settings = files["ProjectSettings/EditorBuildSettings.asset"].decode()
    start = "  m_Scenes:\n"
    if settings.count(start) != 1:
        raise ValueError("Missing Unity build list")
    body = settings.split(start, 1)[1].split("  m_configObjects:", 1)[0]
    rows = re.findall(r"^  - enabled: 1\n    path: ([^\n]+)\n    guid: ([a-f0-9]{32})\n", body, re.M)
    if "".join(f"  - enabled: 1\n    path: {p}\n    guid: {g}\n" for p, g in rows) != body:
        raise ValueError("Expected enabled scenes in Unity build settings")
    expected = {}
    for sample in samples:
        name = sample["scene"]
        path = f"Assets/PolySpecs Arcade/{name}/{name}.unity"
        if path in expected or path not in files or path + ".meta" not in files:
            raise ValueError("Missing or duplicate scene " + name)
        ids = re.findall(r"^guid: ([a-f0-9]{32})$", files[path + ".meta"].decode(), re.M)
        if len(ids) != 1 or ids[0] in expected.values():
            raise ValueError("Invalid or duplicate scene GUID for " + name)
        expected[path] = ids[0]
    if not expected or len(rows) != len(expected) or dict(rows) != expected:
        raise ValueError("Unity build settings differ from the Arcade scene paths or GUIDs")
    if rows[0][0] != next(iter(expected)):
        raise ValueError("The starter must open on " + samples[0]["scene"])

def scan():
    files, groups = {}, {}
    locations = ["ProjectSettings", "Packages/manifest.json", "Packages/packages-lock.json",
                 "Assets/InputSystem_Actions.inputactions", "Assets/Settings", "Assets/XRI", "Assets/UI Toolkit"]
    locations += ["Assets/PolySpecs Arcade/" + r["scene"] for r in SAMPLES]
    locations += ["Assets/PolySpecs Arcade.meta"]
    for location in locations:
        path = PROJECT / location
        if path.is_symlink() or not path.exists():
            raise ValueError("Invalid project path " + location)
        items = list(path.rglob("*")) if path.is_dir() else [path]
        if location.startswith("Assets/") and path.suffix != ".meta":
            items.append(PROJECT / (location + ".meta"))
        hasher, count = sha256(), 0
        for p in sorted(items):
            if p.is_symlink():
                raise ValueError("Unexpected symlink " + str(p))
            if p.is_dir() or p.name == ".DS_Store":
                continue
            name = p.relative_to(PROJECT).as_posix()
            # Unity 6.7 writes local Package Manager state on first launch.
            # Exclude this exact file, still rejecting other unknown inputs.
            if name == "ProjectSettings/PackageManager.policy":
                continue
            if p.suffix not in EXTENSIONS or name in files:
                raise ValueError("Unexpected project file " + name)
            data = p.read_bytes()
            allow(name, data)
            hasher.update(name.encode() + b"\0" + sha256(data).digest())
            files[name] = data
            count += 1
        groups[location] = [count, hasher.hexdigest()]
    validate_scenes(files, SAMPLES)
    return files, groups

def guide(name, release):
    # ZIP roots do not contain Manual/. Link to the release's matching text.
    if not re.fullmatch(r"\d+\.\d+\.\d+", release) or name not in ("Install", "Arcade"):
        raise ValueError("Unexpected release guide")
    repo = "https://github.com/sherbondy/unity-polyspecs"
    text = (ROOT / "Manual" / (name + ".md")).read_text()
    def link(match):
        file = (ROOT / "Manual" / match[1]).resolve()
        if not file.is_file() or ROOT not in file.parents:
            raise ValueError("Missing guide " + match[1])
        return "](" + repo + "/blob/v" + release + "/" + file.relative_to(ROOT).as_posix()
    text = re.sub(r"\]\(((?:\.\./)?[a-zA-Z0-9_-]+\.md)(?=#|\))", link, text)
    return text.replace(repo + "/releases/latest", repo + "/releases/tag/v" + release).encode()


def starter_packages(files):
    """Omit the checkout's Unity CLI transport from the downloadable project."""
    name = "com.unity.pipeline"
    paths = ("Packages/manifest.json", "Packages/packages-lock.json")
    manifest, lock = [json.loads(files[p]) for p in paths]
    direct, resolved = manifest["dependencies"], lock["dependencies"]
    if name not in direct and name not in resolved:
        return
    row = resolved.get(name, {})
    if (name not in direct or row.get("version") != direct[name] or row.get("source") != "registry"
            or row.get("depth") != 0 or any(name in pkg["dependencies"] for pkg in resolved.values())):
        raise ValueError("Check Unity CLI package dependencies before publishing")
    def depths():
        # Include embedded packages, which are implicit roots of the graph.
        todo = [key for key, pkg in resolved.items() if key in direct or pkg["source"] == "embedded"]
        levels = dict.fromkeys(todo, 0)
        for key in todo:
            for dependency in resolved[key]["dependencies"]:
                if dependency not in resolved:
                    raise ValueError("Missing Unity dependency " + dependency)
                if dependency not in levels:
                    todo.append(dependency)
                    levels[dependency] = levels[key] + 1
        if levels.keys() != resolved.keys():
            raise ValueError("Check unreachable Unity packages in the starter")
        return levels

    if depths() != {key: pkg["depth"] for key, pkg in resolved.items()}:
        raise ValueError("Unexpected Unity lockfile depths")
    del direct[name], resolved[name]
    for key, depth in depths().items():
        resolved[key]["depth"] = depth
    for path, obj in zip(paths, (manifest, lock)):
        files[path] = (json.dumps(obj, indent=2) + "\n").encode()
        allow(path, files[path])


def bundle(destination, release, packages):
    modes = {}
    files, groups = scan()
    expected = json.loads(INDEX.read_text())
    if groups != expected:
        diff = [k for k in sorted(groups.keys() | expected.keys()) if groups.get(k) != expected.get(k)]
        raise ValueError("Review changed Unity inputs before publishing the starter: " + ", ".join(diff))
    starter_packages(files)
    for pkg in packages:
        with tarfile.open(fileobj=io.BytesIO((destination / pkg["file"]).read_bytes())) as tar:
            for m in tar:
                path = PurePosixPath(m.name)
                if not m.isfile() or path.parts[0] != "package" or ".." in path.parts:
                    raise ValueError("Unexpected archive entry " + m.name)
                name = "Packages/" + pkg["name"] + "/" + str(path.relative_to("package"))
                if name in files or name.lower().endswith((".spk", ".key", ".pfx", ".pem", ".log")):
                    raise ValueError("Unexpected package file " + name)
                if m.mode not in (0o755, 0o644):
                    raise ValueError("Unexpected package file mode " + m.name)
                modes[name] = m.mode
                files[name] = tar.extractfile(m).read()
                allow(name, files[name])
    for name in ["LICENSE", "THIRD_PARTY_NOTICES.md", "SECURITY.md"]:
        files[name] = (ROOT / name).read_bytes().replace(b"](Playground/Packages/", b"](Packages/")
    files["README.md"] = guide("Arcade", release)
    filename = destination / f"polyspecs-arcade-{release}.zip"
    with zipfile.ZipFile(filename, "w") as output:
        for name, data in sorted(files.items()):
            info = zipfile.ZipInfo(BASE + name)
            info.create_system = 3
            info.external_attr = (0o100000 | modes.get(name, 0o644)) << 16
            output.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    return dict(file=filename.name, sha256=sha256(filename.read_bytes()).hexdigest(),
                bytes=filename.stat().st_size, scenes=[r["scene"] for r in SAMPLES])

if __name__ == "__main__":
    if sys.argv[1:] != ["--fingerprints"]:
        raise SystemExit("Inspect the inputs then use --fingerprints. Build from tools/site-kit.py.")
    print(json.dumps(scan()[1], indent=2))
