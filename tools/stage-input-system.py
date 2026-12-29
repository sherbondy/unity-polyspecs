"""Stage one original Input System 6.7 sample from an installed Unity package."""
import json
from hashlib import sha256
from pathlib import Path


# Keep the entire scene, scripts, controls, prefabs and their Unity identities.
# Only the package-manager descriptor is outside the imported tree.
def descriptors():
    manifest = Path(__file__).resolve().parents[1] / 'Validation/input-system.json'
    result = {}
    for folder, spec in json.loads(manifest.read_bytes()).items():
        if not (folder.isascii() and folder.isalnum() and spec['labs']):
            raise ValueError('Check the sample folder and test projects')
        for lab in spec['labs']:
            if lab in result or not lab.isascii() or not lab.isalnum():
                raise ValueError('Check the Input System project name')
            result[lab] = folder, spec['files'], spec['sha256']
    return result


SAMPLES = descriptors()


def inputs(source, client):
    package = Path(source).resolve(strict=True)
    name, count, digest = SAMPLES[client]
    manifest = package / 'package.json'
    if manifest.resolve() != manifest or manifest.stat().st_size > 65536:
        raise ValueError('Check the local Input System manifest')
    metadata = json.loads(manifest.read_bytes())
    if (metadata.get('name'), metadata.get('version')) != ('com.unity.inputsystem', '6.7.0'):
        raise ValueError('Use the Input System 6.7.0 package root')
    root = package / 'Samples~' / name
    if root.resolve() != root or not root.is_dir():
        raise ValueError('Use the original sample folder')
    blobs = {}
    for p in root.iterdir():
        if p.name.startswith('.'):
            continue
        if p.is_symlink() or not p.is_file() or p.stat().st_size > 524288 or len(blobs) == count:
            raise ValueError(f'Unexpected file in {name}')
        blobs[p.name] = p.read_bytes()
    records = sorted([k, len(data), sha256(data).hexdigest()] for k, data in blobs.items())
    if len(blobs) != count or sha256(json.dumps(records, separators=(',', ':')).encode()).hexdigest() != digest:
        raise ValueError(f'Check the original Input System 6.7.0 sample {name}')
    return name, records, blobs


def stage(source, lab):
    name, records, blobs = inputs(source, lab.name)
    dst = lab / 'Assets' / name
    if dst.parent.absolute() != dst.parent.resolve():
        raise ValueError('Use the private staging directory')
    dst.mkdir()
    for path, data in blobs.items():
        with (dst / path).open('xb') as f:
            f.write(data)
    with (lab / 'Inputs' / 'sample.json').open('x') as out:
        json.dump({'sample': name, 'inputSystem': '6.7.0', 'files': records}, out, indent=2)
        out.write('\n')
