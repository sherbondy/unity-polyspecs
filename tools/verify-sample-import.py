#!/usr/bin/env python3
"""Compare the local Asset Store export to an isolated Unity project without extracting it."""
import argparse
from hashlib import sha256
import json
from pathlib import Path, PurePosixPath
import re
import tarfile


def digest(stream):
    h = sha256()
    for block in iter(lambda: stream.read(1024 * 1024), b""):
        h.update(block)
    return h.hexdigest()


def archive_inventory(package):
    """Read hashes from an archive without writing any Unity assets to disk."""
    entries = {}
    with package.open('rb') as handle:
        package_hash = digest(handle)
    with tarfile.open(package, mode='r:*') as archive:
        for info in archive:
            if not info.isfile():
                continue
            match = re.fullmatch(r'(?:\./)?([0-9a-fA-F]{32})/(pathname|asset)', info.name)
            if not match:
                continue
            guid, key = match.groups()
            entry = entries.setdefault(guid, {})
            if key in entry:
                raise ValueError('Duplicate archive field')
            with archive.extractfile(info) as stream:
                if key == 'pathname':
                    if info.size > 8192:
                        raise ValueError('Excessive asset path length')
                    entry[key] = stream.read().decode('utf-8-sig').splitlines()[0].rstrip('\x00')
                else:
                    entry[key] = digest(stream)
    return package_hash, entries


def verify(package, project):
    project = project.resolve(strict=True)
    package_hash, entries = archive_inventory(package)
    result = {'packageSha256': package_hash, 'files': 0, 'exact': 0, 'scenes': 0,
              'scripts': 0, 'prefabs': 0, 'missing': 0, 'changed': 0, 'guidMismatches': 0, 'relocated': 0, 'exactByType': {}, 'changedByType': {}}
    # A project template can already own the GUID of the Settings folder.
    # Unity then imports the children at the existing path.
    asset_root = project / 'Assets'
    index = {}
    for meta in asset_root.rglob('*.meta'):
        if not meta.is_file() or meta.is_symlink() or asset_root not in meta.resolve().parents:
            continue
        with meta.open('rb') as stream:
            match = re.search(rb'^guid:\s*([a-fA-F0-9]{32})\s*$', stream.read(8192), re.M)
            if match:
                index[match[1].decode()] = meta.with_suffix('')
    problems = []
    for guid, item in entries.items():
        name = item.get('pathname', '')
        if 'asset' not in item or not name.startswith('Assets/'):
            continue
        rel = PurePosixPath(name)
        path = (project / rel).resolve()
        if '..' in rel.parts or project / 'Assets' not in path.parents:
            raise ValueError('Unexpected asset path')
        result['files'] += 1
        for suffix, key in [('.unity', 'scenes'), ('.cs', 'scripts'), ('.prefab', 'prefabs')]:
            if path.suffix.lower() == suffix:
                result[key] += 1
        if not path.is_file() and guid in index:
            path = index[guid].resolve()
            if asset_root not in path.parents:
                raise ValueError('Unexpected destination')
            result['relocated'] += 1
        if not path.is_file():
            result['missing'] += 1
            problems.append(('missing', name))
            continue
        with path.open('rb') as handle:
            if digest(handle) == item['asset']:
                result['exact'] += 1
                ext = result['exactByType']
                ext[path.suffix] = ext.get(path.suffix, 0) + 1
            else:
                result['changed'] += 1
                ext = result['changedByType']
                ext[path.suffix] = ext.get(path.suffix, 0) + 1
                problems.append(('changed', name))
        meta = path.with_name(path.name + '.meta')
        if not meta.is_file() or meta.is_symlink() or not re.search(
                r'^guid:\s*' + guid + r'\s*$', meta.read_text(encoding='utf-8-sig'), re.M):
            result['guidMismatches'] += 1
            problems.append(('guid', name))
    if not result['scenes'] or not result['scripts']:
        raise ValueError('Expected a project with source scripts and scenes')
    return result, problems


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('package', type=Path, help='Local .unitypackage')
    cli.add_argument('project', type=Path, help='Imported project root')
    cli.add_argument('--verbose', action='store_true', help='List changed paths on stderr locally')
    args = cli.parse_args()
    stats, diffs = verify(args.package, args.project)
    print(json.dumps(stats, indent=2))
    if args.verbose:
        import sys
        for issue, relpath in diffs:
            print(issue, relpath, file=sys.stderr)
    raise SystemExit(1 if diffs else 0)
