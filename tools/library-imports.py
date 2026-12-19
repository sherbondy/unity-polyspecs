#!/usr/bin/env python3
"""Verify original scenes and dependencies in the two private Unity 6.7 projects.

Use the Git tree for the exact UniTask revision, the Unity Editor installation,
and the publisher archives. Only aggregate counts and hashes leave the lab.
"""
import argparse
from collections import Counter
from hashlib import sha1, sha256
import json
from pathlib import Path, PurePosixPath
import re
import runpy

ROOT = Path(__file__).resolve().parents[1]
READER = Path(__file__).with_name('verify-sample-import.py')
BASE = ROOT / 'Validation' / 'unity67-library'
REV = '2e993ff18f28c931602a07292df0b0804eebef99'
PREFIX = 'src/UniTask/Assets/Plugins/UniTask/'
STORE = {
    'DOTween': ('DOTween HOTween v2', 'Plugins/Demigiant', '958f67d4ba96c051567678f83478b076b61b6611062a0ed466cbbac5e660b024'),
    'Final IK': ('Final IK', 'Plugins/RootMotion', 'fd98547fa4ca6b7f2c0f7f634f0f3affa31bc3f980df3900bf53523a9ef10555'),
    'Damage Numbers Pro': ('Damage Numbers Pro', 'DamageNumbersPro', '6fd248d8735b5aa709e91bc2044b0652ba8cadff185a407dc6747825d15d232f')
}
TEXT = {
    'TMP Essential Resources': '407cb668cdda07b1535048fd176cf89c951b469f098734217501ef1651264194',
    'TMP Examples & Extras': '072b388b91c179c8419a447c47e1af97b07a5dd0009fbc2b7da5c50b60f43b42'
}
CODE = {'.cs', '.dll', '.asmdef', '.asmref', '.rsp', '.unity', '.prefab'}
# The publisher removes the Editor-only migration utility after running it.
UPGRADER = {'DOTween/Editor/DOTweenUpgradeManager.' + ext for ext in ['dll', 'XML', 'dll.mdb']}


def require(ok, msg):
    if not ok:
        raise ValueError(msg)


def one(files):
    file, = files
    return file


def contents(base):
    require(base.is_dir() and not base.is_symlink(), 'Missing package directory')
    result = {}
    for file in base.rglob('*'):
        require(not file.is_symlink(), 'Unexpected link in library')
        if file.is_file():
            result[file.relative_to(base).as_posix()] = file
    return result


def digest(rows):
    return sha256(json.dumps(sorted(rows), separators=(',', ':')).encode()).hexdigest()


def verify_git(lab, tree):
    source = json.loads(tree.read_bytes())
    locked = json.loads((lab / 'Packages/packages-lock.json').read_bytes())['dependencies']['com.cysharp.unitask']
    require(locked['source'] == 'git' and locked['hash'] == REV == source['sha'] and source['truncated'] is False,
            'Need the complete recursive Git tree for the installed revision')
    blobs = {e['path'][len(PREFIX):]: e['sha'] for e in source['tree']
             if e['type'] == 'blob' and e['path'].startswith(PREFIX)}
    files = contents(one((lab / 'Library/PackageCache').glob('com.cysharp.unitask@*')))
    require(blobs and files.keys() == blobs.keys(), 'Incomplete library or unexpected files')
    for name, file in files.items():
        data = file.read_bytes()
        require(sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest() == blobs[name],
                'Installed file differs from Git ' + name)
    return dict(commit=REV, version=json.loads(files['package.json'].read_bytes())['version'], files=len(files),
                scripts=sum(s.endswith('.cs') for s in files), treeSha256=digest(blobs.items()))


def verify_text(lab, source):
    cache = one((lab / 'Library/PackageCache').glob('com.unity.ugui@*'))
    version = json.loads((cache / 'package.json').read_bytes())['version']
    require(version == json.loads((source / 'package.json').read_bytes())['version'], 'uGUI version changed')
    rows = []
    for part in ['Runtime/TMP', 'Editor/TMP', 'Package Resources']:
        original = contents(source / part)
        installed = contents(cache / part)
        require(original and original.keys() == installed.keys(), 'Incomplete uGUI package')
        for name, path in original.items():
            data = path.read_bytes()
            require(installed[name].read_bytes() == data, 'uGUI content difference')
            rows.append((part + '/' + name, sha256(data).hexdigest()))
    return dict(version=version, files=len(rows), scripts=sum(n.endswith('.cs') for n, h in rows),
                treeSha256=digest(rows))


def verify_assets(lab, archives, folder, selected):
    installed = contents(lab / 'Assets' / folder)
    seen, missing, changed, matched = set(), set(), Counter(), Counter()
    verified, sampled, hashes = [], {}, []
    inventory = runpy.run_path(str(READER))['archive_inventory']
    for archive, expected in archives:
        actual, entries = inventory(archive)
        require(actual == expected, 'Distribution changed ' + archive.stem)
        hashes.append(actual)
        for guid, item in entries.items():
            if 'asset' not in item:
                continue
            path = PurePosixPath(item['pathname'])
            require('..' not in path.parts and path.is_relative_to('Assets/' + folder), 'Unexpected asset path')
            name = path.relative_to('Assets/' + folder).as_posix()
            require(name not in seen, 'Duplicate asset ' + name)
            seen.add(name)
            if name not in installed and folder == 'Plugins/Demigiant' and name in UPGRADER:
                missing.add(name)
                continue
            require(name in installed and name + '.meta' in installed, 'Missing asset ' + name)
            meta = installed[name + '.meta'].read_text(encoding='utf-8-sig')
            require(re.findall(r'^guid:\s*([a-f0-9]{32})\s*$', meta, re.M) == [guid], 'Changed GUID ' + name)
            fingerprint = sha256(installed[name].read_bytes()).hexdigest()
            verified.append((guid, fingerprint))
            ext = path.suffix.lower()
            if fingerprint != item['asset']:
                require(ext == '.mat' or (folder == 'TextMesh Pro' and ext == '.asset' and
                                          '/Fonts & Materials/' in name), 'Modified dependency ' + name)
                changed[ext] += 1
            if ext in CODE:
                matched[ext] += 1
            if ext == '.unity' and path.stem in selected:
                scene = selected[path.stem]
                require(scene not in sampled, 'Ambiguous scene name ' + scene)
                sampled[scene] = fingerprint
    require(not missing or missing == UPGRADER, 'Partially removed migration tool')
    require({k for k in installed if Path(k).suffix.lower() in CODE} ==
            {k for k in seen - missing if Path(k).suffix.lower() in CODE}, 'Unexpected code, prefab or scene')
    require(set(sampled) == set(selected.values()), 'Missing catalog scene')
    return dict(archives=hashes, files=len(seen), exact=len(verified)-sum(changed.values()),
                changed=changed, matched=matched, retiredEditorFiles=len(missing),
                installedSha256=digest(verified), scenes=sampled)


def capture(root, store, builtins, tree):
    catalog = json.loads((ROOT / 'Validation/Packages/scenes.json').read_bytes())
    catalog['Damage Numbers Pro']['dnphdrp'] = 'DNP_3D_HDRP'
    answers = {}
    for secondary in (False, True):
        lab = (root / 'HighDefinition' if secondary else root) / '.work/CompatLab'
        editor = (lab / 'ProjectSettings/ProjectVersion.txt').read_text().splitlines()[0].split()[-1]
        require(re.fullmatch(r'6000\.7\.\d+f\d+', editor), 'Expected Unity 6.7')
        def selected(key):
            return {name: k for k, name in catalog.get(key, {}).items()
                    if not secondary or k in ('dnphdrp', 'tmp28')}
        versions = json.loads((lab / 'Packages/packages-lock.json').read_bytes())['dependencies']
        pipeline = 'com.unity.render-pipelines.' + ('high-definition' if secondary else 'universal')
        packages = {}
        for library, (label, folder, expected) in STORE.items():
            if not secondary or library == 'Damage Numbers Pro':
                archive = one(store.rglob(label + '.unitypackage'))
                packages[library] = verify_assets(lab, [(archive, expected)], folder, selected(library))
        ui = builtins / 'com.unity.ugui'
        text = [(ui / 'Package Resources' / (name + '.unitypackage'), h) for name, h in TEXT.items()]
        key = 'TextMesh Pro'
        packages[key] = verify_assets(lab, text, key, selected(key))
        packages[key]['package'] = verify_text(lab, ui)
        if not secondary:
            packages['UniTask'] = verify_git(lab, tree)
        answers['hdrp' if secondary else 'primary'] = dict(unity=editor, pipeline=pipeline,
            version=versions[pipeline]['version'], packages=packages)
    answers['verifier'] = sha256(Path(__file__).read_bytes() + READER.read_bytes()).hexdigest()
    return answers


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('root', type=Path, help='Parent of .work/CompatLab and HighDefinition')
    cli.add_argument('store', type=Path, help='Folder holding the three original publisher archives')
    cli.add_argument('builtins', type=Path, help='BuiltInPackages folder in the matching Unity Editor')
    cli.add_argument('tree', type=Path, help='Recursive UniTask Git tree JSON at ' + REV)
    cli.add_argument('--record', action='store_true')
    args = cli.parse_args()
    report = capture(args.root, args.store, args.builtins, args.tree)
    output = BASE / 'imports.json'
    if args.record:
        BASE.mkdir(exist_ok=True)
        output.write_text(json.dumps(report, indent=2, sort_keys=True) + '\n')
    require(report == json.loads(output.read_bytes()), 'Private source changes detected')
    for key in ['primary', 'hdrp']:
        print(key, [(name, r['files'], r.get('changed', {})) for name, r in report[key]['packages'].items()])
