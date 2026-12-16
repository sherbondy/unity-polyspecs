#!/usr/bin/env python3
"""Compare the five private library inputs with their installed distributions.

The public result contains counts and digests only. The tool never extracts or
writes a library. It can be rerun locally after the project has been imported.
"""
import argparse
from collections import Counter
from hashlib import sha1, sha256
import json
from pathlib import Path, PurePosixPath
import re
import runpy

ROOT = Path(__file__).resolve().parents[1]
LAB = ROOT / '.work/CompatLab'
CACHE = LAB / 'Library/PackageCache'
OUTPUT = ROOT / 'Validation/package-imports.json'
READER = Path(__file__).with_name('verify-sample-import.py')
COMMIT = '73a63b7f672b88f7e9992f6917eb458a8cbb6fa9'
PREFIX = 'src/UniTask/Assets/Plugins/UniTask/'
STORE = {
    'DOTween': ('DOTween HOTween v2', 'Plugins/Demigiant', 'ff022f083cd370a3b615d767969996eb8b76dbb7126c1a62e3f80642d9e22f24'),
    'Final IK': ('Final IK', 'Plugins/RootMotion', '76dfbc5b1438057f956b91dedad7a40e7b8d161bbfd81e520ec330404d28c441'),
    'Damage Numbers Pro': ('Damage Numbers Pro', 'DamageNumbersPro', '81b402baca3d348ef41cb69bce1d77fb67da5abec843e418165d0014192b4262')
}
TMP = {
    'TMP Essential Resources': '58564ec64cef8a8cea3d0b8ffb5e6fecf4176d544a2f6a29a2b43a0a33256431',
    'TMP Examples & Extras': 'd4091e271f4e93f1cf42bad0ad92d9d347f4cb603200daafdcd484a83f6c2df0'
}
CODE = {'.cs', '.dll', '.asmdef', '.asmref', '.rsp', '.unity', '.prefab'}


def require(value, why):
    if not value:
        raise ValueError(why)


def one(items):
    choice, = items
    return choice


def contents(base):
    entries = {}
    require(base.is_dir() and not base.is_symlink(), 'Expected an imported library')
    for p in base.rglob('*'):
        require(not p.is_symlink(), 'Unexpected link in library')
        if p.is_file():
            entries[p.relative_to(base).as_posix()] = p
    return entries


def manifest(rows):
    raw = json.dumps(sorted(rows), separators=(',', ':'), ensure_ascii=True)
    return sha256(raw.encode()).hexdigest()


def git_blob(value):
    return sha1(b'blob ' + str(len(value)).encode() + b'\0' + value).hexdigest()


def git_package():
    directory = one(CACHE.glob('com.cysharp.unitask@*'))
    entry = json.loads((LAB / 'Packages/packages-lock.json').read_bytes())['dependencies']['com.cysharp.unitask']
    tree = json.loads((LAB / 'Inputs/unitask-tree.json').read_bytes())
    require(entry['hash'] == COMMIT == tree['sha'] and entry['source'] == 'git' and tree['truncated'] is False,
            'Expected the locked Git tree')
    blobs = {f['path'][len(PREFIX):]: f['sha'] for f in tree['tree']
             if f['type'] == 'blob' and f['path'].startswith(PREFIX)}
    paths = contents(directory)
    require(len(paths) > 0 and paths.keys() == blobs.keys(), 'Package files differ from pinned Git tree')
    original = (LAB / 'Inputs/unitask-manifest.json').read_bytes()
    for name, path in paths.items():
        payload = path.read_bytes()
        if name == 'package.json':
            # Unity adds a cache identifier and reformats the JSON.
            installed = json.loads(payload)
            require(installed.pop('_fingerprint', '').startswith(directory.name.split('@')[1]) and
                    installed == json.loads(original), 'Unexpected package manifest change')
            payload = original
        require(git_blob(payload) == blobs[name], 'Git blob mismatch for ' + name)
    return dict(version=json.loads(original)['version'], commit=COMMIT, files=len(paths),
                scripts=sum(name.endswith('.cs') for name in paths), treeSha256=manifest(blobs.items()),
                manifest='Compared JSON before Unity cache fingerprint and formatting')


def unity_package(builtins):
    cache = one(CACHE.glob('com.unity.ugui@*'))
    source = builtins / 'com.unity.ugui'
    version = json.loads((source / 'package.json').read_bytes())['version']
    require(version == json.loads((cache / 'package.json').read_bytes())['version'], 'uGUI version mismatch')
    rows = []
    scripts = {}
    for part in ('Runtime/TMP', 'Editor/TMP', 'Package Resources'):
        original = contents(source / part)
        installed = contents(cache / part)
        require(original and original.keys() == installed.keys(), 'Incomplete uGUI package')
        for name, path in original.items():
            payload = path.read_bytes()
            require(installed[name].read_bytes() == payload, 'uGUI content difference')
            rows.append((part + '/' + name, sha256(payload).hexdigest()))
        scripts[part] = sum(n.endswith('.cs') for n in original)
    return dict(version=version, runtimeScripts=scripts['Runtime/TMP'], editorScripts=scripts['Editor/TMP'],
                files=len(rows), treeSha256=manifest(rows))


def check_assets(archives, folder):
    installed = contents(LAB / 'Assets' / folder)
    observed = []
    seen = set()
    counts = Counter()
    differences = Counter()
    hashes = []
    inventory = runpy.run_path(str(READER))['archive_inventory']
    for archive, expected in archives:
        fingerprint, entries = inventory(archive)
        require(fingerprint == expected, 'Review the new distribution of ' + archive.stem)
        hashes.append(fingerprint)
        for guid, item in entries.items():
            if 'asset' not in item:
                continue
            path = PurePosixPath(item['pathname'])
            require('..' not in path.parts and path.is_relative_to('Assets/' + folder), 'Unexpected asset path')
            name = path.relative_to('Assets/' + folder).as_posix()
            require(name in installed and name not in seen, 'Missing or duplicate package asset ' + name)
            seen.add(name)
            file = installed[name]
            metaname = name + '.meta'
            require(metaname in installed and re.search(r'^guid:\s*' + guid + r'\s*$',
                    installed[metaname].read_text(encoding='utf-8-sig'), re.M), 'Changed asset identity')
            suffix = file.suffix.lower()
            actual = sha256(file.read_bytes()).hexdigest()
            observed.append((guid, actual))
            if actual != item['asset']:
                require(suffix in ('.mat', '.asset'), 'Modified dependency ' + name)
                differences[suffix] += 1
            if suffix in CODE:
                counts[suffix] += 1
    require({s for s in installed if Path(s).suffix.lower() in CODE} ==
            {s for s in seen if Path(s).suffix.lower() in CODE}, 'Unexpected code or test asset inside the library')
    return dict(archives=hashes, files=len(seen), exact=len(seen)-sum(differences.values()),
                matched=counts, changed=differences, importedSha256=manifest(observed))


def capture(store, builtins):
    reports = {}
    for name, (label, folder, digest) in STORE.items():
        reports[name] = check_assets([(one(store.rglob(label + '.unitypackage')), digest)], folder)
    bundles = [(builtins / 'com.unity.ugui/Package Resources' / (label + '.unitypackage'), digest)
               for label, digest in TMP.items()]
    reports['TextMesh Pro'] = check_assets(bundles, 'TextMesh Pro')
    reports['TextMesh Pro']['package'] = unity_package(builtins)
    reports['UniTask'] = git_package()
    return dict(packages=reports, verifier=sha256(Path(__file__).read_bytes() + READER.read_bytes()).hexdigest())


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('store', type=Path, help='Folder holding the original seller archives')
    cli.add_argument('builtins', type=Path, help='BuiltInPackages directory of the Unity installation')
    cli.add_argument('--record', action='store_true')
    args = cli.parse_args()
    result = capture(args.store, args.builtins)
    if args.record:
        OUTPUT.write_text(json.dumps(result, sort_keys=True, indent=2) + '\n')
    require(result == json.loads(OUTPUT.read_text()), 'Private source changes detected')
    for name, report in result['packages'].items():
        print(name, report.get('exact', report['files']), '/', report['files'], 'files',
              dict(report.get('changed', {})))
