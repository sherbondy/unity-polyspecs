"""Compare a fresh starter export with the same scenes exported from Playground.

Run BuildArcade.cs in each project before opening the generated projects in
Lens Studio. The projects must use their own Unity Library and import state.
"""
from argparse import ArgumentParser
from hashlib import sha256
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def require(ok, message):
    if not ok:
        raise ValueError(message)


def output(project):
    parent = project.resolve() / 'Builds'
    folder = Path((parent / 'latest-arcade.txt').read_text().strip()).resolve()
    require(folder.parent == parent and folder.name.startswith('Arcade-'), 'Check BuildArcade output')
    return folder


def inspect(folder, row):
    require(not folder.is_symlink(), 'Use independent exports')
    report = json.loads((folder / 'report.json').read_bytes())
    label = row['scene']
    for field in ('scene', 'unity', 'packageId', 'methods', 'objects', 'triangles', 'issues'):
        require(report[field] == row[field], f'{label} changed {field}')
    spk = (folder / 'PolySpecs.spk').read_bytes()
    require(report['accepted'] and report['signatureVerified'] and report['mode'] == 'Standalone' and
            0 < len(spk) == report['packageBytes'] <= 25_000_000 and sha256(spk).hexdigest() == report['sha256'],
            f'Check the signed package for {label}')
    files = {}
    for path in sorted(folder.rglob('*')):
        require(not path.is_symlink(), f'Unexpected link in {label}')
        name = path.relative_to(folder).as_posix()
        # The first CLI attempt has a separate log after a successful
        # retry. Only root diagnostics are outside the generated project.
        if path.is_dir() or name in ('PolySpecs.spk', 'build.log', 'build.retry.log', 'report.json'):
            continue
        require(path.is_file() and (name in ('Licenses.txt', 'scene.json', 'methods.js', 'Project/PolySpecs.esproj')
                                    or name.startswith('Project/Assets/')), f'Use an unopened Lens project for {label}')
        files[name] = sha256(path.read_bytes()).hexdigest()
    require({'scene.json', 'methods.js', 'Project/PolySpecs.esproj', 'Project/Assets/Bridge.js'} <= files.keys(),
            f'Incomplete export for {label}')
    return files, report


def compare(starter):
    base = output(ROOT / 'Playground')
    other = output(starter)
    require(base != other and not base.samefile(other), 'Use the extracted starter as the second project')
    arc = json.loads((ROOT / 'Validation/arcade.json').read_bytes())
    kit = json.loads((ROOT / 'Validation/starter.json').read_bytes())
    labels = {row['slug'] for row in arc}
    require(len(labels) == len(arc) and all({p.name for p in run.iterdir() if p.is_dir()} == labels
                                            for run in (base, other)), 'Incomplete Arcade set')
    require({r['scene'] for r in kit['scenes']} == {r['scene'] for r in arc}, 'Different scene catalogs')
    builds = []
    for row in arc:
        slug = row['slug']
        a, original = inspect(base / slug, row)
        b, fresh = inspect(other / slug, row)
        require(original['sha256'] == row['sha256'] and a['Project/Assets/Bridge.js'] == row['scriptSha256'],
                f'Update arcade.json from the reviewed {slug} build')
        changed = sorted(k for k in a.keys() | b.keys() if a.get(k) != b.get(k))
        require(not changed, f'{slug} differs in {changed}')
        for name in ('scene.json', 'methods.js'):
            require(a[name] == sha256((ROOT / 'Examples' / slug / name).read_bytes()).hexdigest(),
                    f'Check Examples/{slug}/{name}')
        # Only the two runs' local signing, metadata and logs may differ.
        # Publish the generated files' combined digest, never a local path.
        builds.append(dict(slug=slug, sourceSpk=original['sha256'], starterSpk=fresh['sha256'],
                           signatureVerified=fresh['signatureVerified'], packageBytes=fresh['packageBytes'],
                           matchedFiles=len(a), filesSha256=sha256(json.dumps(a, sort_keys=True).encode()).hexdigest(),
                           scriptSha256=b['Project/Assets/Bridge.js'], sceneSha256=b['scene.json'],
                           methodsSha256=b['methods.js']))
    return dict(starter=kit['sha256'], unity=kit['unity'], rows=builds)


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('starter', type=Path, help='Extracted PolySpecsArcade Unity project')
    parser.add_argument('--write', action='store_true', help='Record only after every comparison passes')
    args = parser.parse_args()
    proof = compare(args.starter)
    print(len(proof['rows']), 'signed starter builds,', sum(r['matchedFiles'] for r in proof['rows']),
          'generated files match Playground')
    if args.write:
        (ROOT / 'Validation/arcade-exports.json').write_text(json.dumps(proof, indent=2) + '\n')
