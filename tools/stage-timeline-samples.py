"""Read the Unity 6.7 Timeline customization scripts and built-in TMP assets.

Use unmodified files from Package Manager in a private player project.
No package sources or font assets are stored in the repository.
"""
from pathlib import Path, PurePosixPath
from hashlib import sha256
import json
import tarfile
from io import BytesIO

SECTIONS = ('Utilities', 'Text', 'Tween', 'TimeDilation')


def read(path, limit=1024 * 1024):
    if path.resolve() != path or not path.is_file() or path.stat().st_size > limit:
        raise ValueError('Expected an installed package file ' + path.name)
    return path.read_bytes()


def installed(package, version):
    package = package.resolve(strict=True)
    meta = json.loads(read(package / 'package.json'))
    if meta['version'] != version:
        raise ValueError(f"{meta['name']} {version} required")
    return package


def originals(timeline, ugui, pins):
    source = installed(timeline, pins['timeline']) / 'Samples~/Customization'
    files = {}
    actual = {}
    for folder in SECTIONS:
        directory = source / folder
        if directory.resolve() != directory or not directory.is_dir():
            raise ValueError('Missing Timeline sample ' + folder)
        for path in sorted(directory.iterdir()):
            if path.is_file() and path.name.endswith(('.cs', '.asmdef', '.cs.meta', '.asmdef.meta')):
                rel = path.relative_to(source).as_posix()
                data = read(path)
                actual[rel] = sha256(data).hexdigest()
                files['Assets/Customization/' + rel] = data
    if actual != pins['files']:
        raise ValueError("Timeline sample sources or assembly definitions changed")

    essentials = installed(ugui, pins['ugui']) / 'Package Resources/TMP Essential Resources.unitypackage'
    blob = read(essentials, 16 * 1024 * 1024)
    if sha256(blob).hexdigest() != pins['resources']:
        raise ValueError("TMP Essential Resources changed")
    with tarfile.open(fileobj=BytesIO(blob), mode='r:gz') as archive:
        members = {item.name: item for item in archive if item.isfile()}
        for name, item in members.items():
            if not name.endswith('/pathname'):
                continue
            root = name[:-8]
            target = PurePosixPath(archive.extractfile(item).read().decode('utf-8'))
            if '..' in target.parts or target.parts[:2] != ('Assets', 'TextMesh Pro'):
                raise ValueError('Unexpected TMP destination')
            for entry, suffix in (('asset.meta', '.meta'), ('asset', '')):
                if root + entry not in members:
                    if not suffix:
                        continue  # Folder
                    raise ValueError('Missing asset metadata')
                dst = target.as_posix() + suffix
                if dst in files:
                    raise ValueError('Duplicate TMP destination')
                files[dst] = archive.extractfile(members[root+entry]).read()
    return files


def stage(source, lab):
    base = Path(__file__).resolve().parents[1] / 'Validation'
    pins = json.loads((base / 'timeline-samples.json').read_bytes())

    def cached(key, name):
        versions = []
        for candidate in sorted(Path(source).glob(name + '@*')):
            manifest = candidate / 'package.json'
            if not manifest.is_file() or candidate.resolve() != candidate or manifest.is_symlink():
                continue
            metadata = json.loads(read(manifest))
            if (metadata['name'], metadata['version']) == (name, pins[key]):
                versions.append(candidate)
        if len(versions) != 1:
            raise ValueError('Expected one ' + name + ' ' + pins[key] + ' in Library/PackageCache')
        return versions[0]

    files = originals(cached('timeline', 'com.unity.timeline'), cached('ugui', 'com.unity.ugui'), pins)
    for name, data in files.items():
        dest = lab / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        with dest.open('xb') as f:
            f.write(data)
