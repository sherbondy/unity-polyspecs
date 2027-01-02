"""Copy only the original Unity sample files named by one signed comparison.

The caller supplies a package directory or a checkout. Nothing is downloaded
or installed, and a modified sample cannot be silently used as a control.
"""
from hashlib import sha256
from pathlib import Path
import json
import re

ROOT = Path(__file__).resolve().parents[1]


def fixture(name):
    if not re.fullmatch('[A-Z][A-Za-z0-9]+', name):
        raise ValueError('Unknown sample')
    return json.loads((ROOT / 'Validation/Players' / name / 'Fixtures/sources.json').read_bytes())


def child(folder, relative):
    if not isinstance(relative, str) or not re.fullmatch(r'[A-Za-z0-9_.~ /-]+', relative):
        raise ValueError('Invalid sample path')
    if any(part in ('', '.', '..') for part in relative.split('/')):
        raise ValueError('Unexpected sample path')
    path = folder / relative
    if path.resolve() != path or folder not in path.parents:
        raise ValueError('Linked sample path ' + relative)
    return path


def checked(folder, key, digest):
    file = child(folder, key)
    if not file.is_file() or file.stat().st_size > 4_000_000:
        raise ValueError('Missing or unexpected Unity sample file ' + key)
    data = file.read_bytes()
    if sha256(data).hexdigest() != digest:
        raise ValueError('Unity sample changed. Check the source revision of ' + key)
    return data


def write(files):
    for path in files:
        if path.exists() or path.is_symlink():
            raise FileExistsError(path)
    for path, data in files.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open('xb') as output:
            output.write(data)


def materialize(source, lab, spec):
    if 'package' in spec:
        raw = child(source, 'package.json')
        if not raw.is_file() or raw.stat().st_size > 262144:
            raise ValueError('Expected an installed Unity package')
        installed = json.loads(raw.read_bytes())
        if (installed.get('name'), installed.get('version')) != (spec['package'], spec['version']):
            raise ValueError('Use ' + spec['package'] + '@' + spec['version'])
    elif not spec.get('repository') or not re.fullmatch('[a-f0-9]{40}', spec['revision']):
        raise ValueError('Expected a pinned sample revision')
    files = {}
    for key, destination, digest in spec['files']:
        target = child(lab, destination)
        if not destination.startswith('Assets/') or target in files:
            raise ValueError('Invalid sample destination ' + destination)
        files[target] = checked(source, key, digest)
    if not files:
        raise ValueError('Missing Unity sample inputs')
    return files


def stage(source, lab):
    spec = fixture(lab.name)
    files = materialize(source, lab, spec)
    # Match the render pipeline of the independent reference player.
    for relative, digest in spec.get('projectFiles', {}).items():
        if not (re.fullmatch(r'Assets/Settings/[A-Za-z0-9_]+[.]asset([.]meta)?', relative) or
                relative in ('ProjectSettings/TagManager.asset', 'ProjectSettings/QualitySettings.asset',
                             'ProjectSettings/GraphicsSettings.asset')):
            raise ValueError('Unexpected pipeline setting')
        target = child(lab, relative)
        if target in files:
            raise ValueError('Repeated pipeline setting')
        files[target] = checked(ROOT / 'Playground', relative, digest)
    write(files)
