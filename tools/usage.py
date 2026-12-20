"""Find Unity API calls in pinned sample scripts without executing a Unity project.

Use Python 3.10+, the .NET 10 SDK and Playground's Unity version. Use --assemblies for
the Library/ScriptAssemblies folder from a trusted, compiled Unity project.
Pass --assets to survey your own local Assets directory. No source code or paths
go into the report. The collector never follows symbolic links to other files.
"""
import argparse
from collections import Counter, defaultdict
from hashlib import sha1, sha256
import json
import os
import plistlib
from pathlib import Path
import re
import subprocess
import tempfile
from upstream import PINS, ROOT, location, git

PIN = (ROOT / "Playground/ProjectSettings/ProjectVersion.txt").read_text()
MATCH = re.search(r"^m_EditorVersion: (\d+\.\d+\.\d+[a-z]\d+)$", PIN, re.M)
if not MATCH:
    raise RuntimeError("Missing Unity version in ProjectVersion.txt")
DEFAULT = Path("/Applications/Unity/Hub/Editor") / MATCH[1] / "Unity.app/Contents"
ASSEMBLIES = ROOT / "Playground" / "Library" / "ScriptAssemblies"
BINDINGS = ROOT / "Playground" / "Packages" / "com.polyspecs.bridge" / "Runtime~" / "bindings.json"
SKIP = frozenset({
    "editor", "editmode", "tests", "test", "editor tests", "plugins", "documentation~",
    "third party", "thirdparty", "third-party", "textmesh pro", "demigiant",
    "external", "external packages", "standard assets", "node_modules"
})


def include(rel):
    return (rel.suffix == ".cs" and not rel.name.lower().endswith((".generated.cs", ".g.cs"))
            and not any(s.lower() in SKIP or s.startswith(".") for s in rel.parts))


def select(root, rel, digest, oid=None):
    if rel.is_absolute() or ".." in rel.parts:
        raise RuntimeError("Source path must stay inside the selected directory.")
    if not include(rel):
        return False
    p = root / rel
    if p.resolve() != p or not p.is_file():
        raise RuntimeError("Input missing or outside Assets. Check the checkout and sparse patterns.")
    if p.stat().st_size > 1024 * 1024:
        return False
    data = p.read_bytes()
    if oid and sha1(b"blob %d\0" % len(data) + data).hexdigest() != oid:
        raise RuntimeError("Upstream .cs bytes differ from pin. Run this in an unmodified sparse checkout.")
    if data.startswith(b"version https://git-lfs.github.com/") or re.search(rb"<auto[- ]?generated", data[:1200], re.I):
        return False
    digest.update(rel.as_posix().encode() + b"\0" + sha256(data).digest())
    return True


def corpus(pins, digest):
    for name in pins:
        root = location(name)
        if root != root.resolve():
            raise RuntimeError("Use an unlinked sample cache inside .work/upstream.")
        if not root.is_dir() or git(root, "rev-parse", "HEAD") != PINS[name]:
            raise RuntimeError("Missing pin for " + name + ". Run python3 tools/upstream.py first.")
        files = defaultdict(list)
        for line in git(root, "ls-tree", "-r", "-z", "HEAD").split("\0"):
            if not line or not line.endswith(".cs"):
                continue
            meta, path = line.split("\t", 1)
            mode, kind, oid = meta.split()
            rel = Path(path)
            if kind != "blob" or mode == "120000":
                continue
            # Keep app scripts in each Unity project separate from other
            # projects and library package implementations in that repository.
            if "Assets" in rel.parts:
                group = rel.parts[:rel.parts.index("Assets")]
            elif len(rel.parts) == 1:
                group = ()
            else:
                continue
            if "Packages" in group or "LocalPackages" in group:
                continue
            if select(root, rel, digest, oid):
                files[group].append(str(root / rel))
        if not files:
            raise RuntimeError("Empty application scope in " + name)
        yield name, list(files.values())


def own(root, digest):
    if root.is_symlink():
        raise ValueError("Choose the real Assets directory.")
    root = root.resolve(strict=True)
    if not root.is_dir() or root.name != "Assets":
        raise ValueError("Pass one project's Assets directory.")
    files = [str(p) for p in sorted(root.rglob("*.cs")) if not p.is_symlink()
             and select(root, p.relative_to(root), digest)]
    if not files:
        raise RuntimeError("No runtime scripts found.")
    return {"local": [files]}


def editor_version(contents, assemblies):
    """Use the actual editor metadata, including non-Hub install locations."""
    contents, assemblies = contents.resolve(), assemblies.resolve()
    info = contents / "Info.plist"
    installed = None
    if info.is_file():
        with info.open("rb") as stream:
            installed = plistlib.load(stream).get("CFBundleVersion")
        if not isinstance(installed, str) or not re.fullmatch(r"6000\.\d{1,2}\.\d+[a-z]\d+", installed):
            raise ValueError("Select a Unity 6 Editor with a valid Info.plist.")
    elif contents.parent.name == "Unity.app" and re.fullmatch(r"6000\.\d{1,2}\.\d+[a-z]\d+", contents.parent.parent.name):
        installed = contents.parent.parent.name

    settings = assemblies.parent.parent / "ProjectSettings/ProjectVersion.txt"
    reference = None
    if settings.is_file():
        project = re.search(r"^m_EditorVersion: (6000\.\d{1,2}\.\d+[a-z]\d+)$", settings.read_text(), re.M)
        if not project:
            raise ValueError("Expected a Unity 6 reference project in --assemblies.")
        reference = project[1]
    if installed and reference and installed != reference:
        raise ValueError(f"Editor {installed} differs from the {reference} reference project. "
                         "Pass --unity and --assemblies from the same Unity build.")
    if not (installed or reference):
        raise ValueError("Cannot identify the Editor. Supply Unity Contents or a compiled Unity 6 project.")
    return installed or reference


def run(contents, groups, assemblies=ASSEMBLIES):
    version = editor_version(contents, assemblies)
    env = dict(os.environ, DOTNET_CLI_TELEMETRY_OPTOUT="1", DOTNET_GENERATE_ASPNET_CERTIFICATE="false",
               DOTNET_CLI_HOME=str(ROOT / ".work/dotnet"), DOTNET_NOLOGO="1")
    tool = ROOT / "tools/usage"
    subprocess.run(["dotnet", "build", tool, "-c", "Release", "--verbosity", "quiet"],
                   env=env, cwd=ROOT, check=True)
    with tempfile.TemporaryDirectory(dir=ROOT / ".work") as tmp:
        paths = Path(tmp) / "input.json"
        paths.write_text(json.dumps(groups))
        result = subprocess.run(["dotnet", tool / "bin/Release/net10.0/Usage.dll",
                                 contents.resolve(), assemblies.resolve(), paths, version],
                                env=env, cwd=ROOT, stdout=subprocess.PIPE, text=True, check=True)
    versions, *rows = map(json.loads, result.stdout.splitlines())
    if versions.get('unity') != version or list(groups) != [r["project"] for r in rows]:
        raise RuntimeError("Incomplete Roslyn survey")
    return versions, rows


def report(versions, rows, digest):
    ids = defaultdict(list)
    files, sites = Counter(), Counter()
    for i, row in enumerate(rows):
        calls = row.pop("calls")
        row["members"] = len(calls)
        if row["project"] in PINS:
            row["sha"] = PINS[row["project"]]
        for use in calls:
            key = use["member"]
            ids[key].append(i)
            files[key] += use["files"]
            sites[key] += use["sites"]
    ordered = sorted(ids, key=lambda k: (-len(ids[k]), -files[k], -sites[k], k))
    return {"format": 1, "digest": digest.hexdigest(), "environment": versions, "samples": rows,
            "columns": ["member", "files", "sites", "sampleIndices"],
            "members": [[k, files[k], sites[k], ids[k]] for k in ordered]}


def namespace(call):
    kind = call[:-6] if call.endswith("..ctor") else call.rpartition(".")[0]
    if not kind.startswith(("Unity.", "UnityEngine.", "UnityEditor.", "PolySpecs.", "System.", "TMPro.")):
        kind = "UnityEngine." + kind
    return kind.rpartition(".")[0]


def summary(data, limit, match, area="", presence="unlisted", grouped=False, evidence=None):
    known = {kind + "." + method for kind, entries in json.loads(BINDINGS.read_text()).items()
             for method in entries.split()}
    inputs = data["samples"]
    print(len(inputs), "sources,", sum(s["files"] for s in inputs), "scripts,",
          sum(s["errors"] for s in inputs), "scripts with diagnostics,", len(data["members"]), "Unity members.")
    candidates = [v for v in data["members"] if not area or namespace(v[0]) == area]
    def totals(rows):
        listed = [v for v in rows if v[0] in known]
        return (str(len(listed)) + "/" + str(len(rows)) + " names listed, " +
                str(sum(v[2] for v in listed)) + "/" + str(sum(v[2] for v in rows)) + " static uses")
    if evidence is not None:
        rows = evidence["survey"]
        def count(column):
            return sum(1 for key, *_ in candidates if rows.get(key, [0]*5)[column])
        hits = sum(1 for key, *_ in candidates if key in rows and (rows[key][2] or rows[key][4]))
        print("Signed replays ·", hits, "names observed,", count(2), "via a binding,", count(4),
              "via a compiled C# body. A name may use both paths.")
    print((area + " · " if area else "") + totals(candidates) + ". A name match cannot verify an overload or behavior.")
    if grouped:
        by_area = defaultdict(list)
        for row in candidates:
            by_area[namespace(row[0])].append(row)
        for name, rows in sorted(by_area.items()):
            print(name, "·", totals(rows))
        return
    print(presence.capitalize(), "names (repositories, files, call sites)")
    selected = [v for v in candidates if (presence == "all" or (v[0] in known) == (presence == "listed"))
                and match.lower() in v[0].lower()]
    for key, files, sites, indices in selected[:limit]:
        suffix = ""
        if evidence is not None:
            if key in rows:
                declared, bound, reached, managed, entered = rows[key]
                suffix = (f"  · {declared} declared, binding {reached}/{bound}, C# {entered}/{managed}"
                          if declared else "  · no public declaration matched")
            else:
                suffix = "  · outside pinned survey"
        print(f"{len(indices):3} {files:4} {sites:5}  {key}{suffix}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--unity", type=Path, default=DEFAULT, help=f"Trusted Unity Contents directory (default {DEFAULT})")
    parser.add_argument("--assemblies", type=Path, default=ASSEMBLIES,
                        help="Trusted reference project's Library/ScriptAssemblies directory")
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--assets", type=Path, help="Inspect one local Assets directory")
    group.add_argument("--samples", nargs="+", choices=PINS, help="Only the named pinned repositories")
    group.add_argument("--read", type=Path, help="Reuse a saved report, no .NET or Unity needed")
    parser.add_argument("--save", type=Path, help="Write aggregate member names and counts")
    parser.add_argument("--limit", type=int, default=25)
    parser.add_argument("--match", default="", help="Filter member names by substring")
    parser.add_argument("--namespace", default="", help="Select one exact namespace, including UnityEngine when applicable")
    parser.add_argument("--evidence", action="store_true",
                        help="Show Unity 6.7 signed replay counts by member name (observed/emitted overloads)")
    parser.add_argument("--presence", choices=("listed", "unlisted", "all"), default="unlisted")
    parser.add_argument("--group-by-namespace", action="store_true",
                        help="Summarize each namespace instead of filtering and printing individual calls")
    args = parser.parse_args()
    if args.limit < 0:
        parser.error("--limit must be at least zero")
    if args.save and (args.save.suffix != ".json" or args.save.is_symlink()):
        parser.error("Choose a .json file to save the report.")
    if args.samples and len(args.samples) != len(set(args.samples)):
        parser.error("Specify each repository only once.")
    if args.read:
        data = json.loads(args.read.read_text())
    else:
        work = ROOT / ".work"
        if work.is_symlink():
            raise ValueError("Use a real directory for .work.")
        work.mkdir(exist_ok=True)
        digest = sha256()
        inputs = own(args.assets, digest) if args.assets else dict(corpus(args.samples or PINS, digest))
        if not args.assemblies.is_dir():
            parser.error("Pass --assemblies with a compiled reference project's Library/ScriptAssemblies directory.")
        data = report(*run(args.unity, inputs, args.assemblies), digest)
    if args.save:
        args.save.write_text(json.dumps(data, separators=(",", ":")) + "\n")
    evidence = None
    if args.evidence:
        if args.group_by_namespace:
            parser.error("--evidence requires individual names")
        evidence = json.loads((ROOT / "Validation/bindings67.json").read_text())
        payload = json.dumps(evidence["survey"], sort_keys=True, separators=(",", ":")).encode()
        if sha256(payload).hexdigest() != evidence["surveySha256"]:
            parser.error("Verify the release's signed replay evidence")
    summary(data, args.limit, args.match, args.namespace, args.presence, args.group_by_namespace, evidence)


if __name__ == "__main__":
    main()
