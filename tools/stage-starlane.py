"""Stage the Addressables SpaceShooter sample from a local Unity checkout."""
from hashlib import sha256
from pathlib import Path
import json

COMMIT = '3112f7dc30f30d4c118a03de9c3d7ccc56e89bb2'
DIGEST = '493ab6f4adad546a97978bef88e4e0280e3d710e057a06db6373e2efa9b90edb'
SCENE = 'Assets/SpaceShooter_bootstrap.unity'
SETTINGS = (
    'ProjectSettings', 'GraphicsSettings', 'TimeManager', 'DynamicsManager',
    'Physics2DSettings', 'TagManager', 'QualitySettings', 'AudioManager', 'InputManager',
)


def inputs(source):
    if (source / 'Basic/SpaceShooter').is_dir():
        raise ValueError('Supply the Basic/SpaceShooter directory.')
    paths = ['ProjectSettings/' + name + '.asset' for name in SETTINGS]
    root = source / 'Assets'
    if root.resolve() != root or not root.is_dir():
        raise ValueError(f'Expected a local directory at {root}')
    for path in sorted(root.rglob('*')):
        if path.is_symlink():
            raise ValueError(f'Unexpected symlink at {path}')
        if path.is_file():
            paths.append(path.relative_to(source).as_posix())
    return paths


def digest(records):
    return sha256(json.dumps(sorted(records), separators=(',', ':')).encode()).hexdigest()


def stage(source, lab):
    source = Path(source).resolve(strict=True)
    paths = inputs(source)
    if len(paths) != 238 or len(set(paths)) != len(paths) or SCENE not in paths:
        raise ValueError(f'Use Addressables SpaceShooter from {COMMIT}, before opening it in Unity.')
    records = []
    for name in paths:
        path = source / name
        if path.resolve() != path or not path.is_file() or path.stat().st_size > 21000000:
            raise ValueError(f'Check the original asset at {name}')
        data = path.read_bytes()
        records.append([name, len(data), sha256(data).hexdigest()])
    if digest(records) != DIGEST:
        raise ValueError('Addressables SpaceShooter source mismatch. Use the pinned checkout without changes.')
    for name, size, checksum in records:
        src, dst = source / name, lab / name
        if dst.absolute() != dst.resolve() or src.resolve() != src:
            raise ValueError(f'Unexpected link in {name}')
        data = src.read_bytes()
        if len(data) != size or sha256(data).hexdigest() != checksum:
            raise ValueError(f'Source changed during import at {name}')
        dst.parent.mkdir(parents=True, exist_ok=True)
        with dst.open('xb') as handle:
            handle.write(data)
    (lab / 'Inputs' / 'spaceshooter.json').write_text(json.dumps({
        'commit': COMMIT, 'sha256': DIGEST, 'files': sorted(records)
    }, indent=2) + '\n')
