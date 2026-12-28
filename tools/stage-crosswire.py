"""Stage the complete playable Robodash level from a local Unity checkout."""
from hashlib import sha256
from pathlib import Path
import json

COMMIT = '517931743ef3da8440af44ff3f2efb415e9599bd'
DIGEST = '244ec6fe4deb0d32a63b4e0c452890e92cd5dfecf88cdce1474e3a7ec457a4b3'
SCENE = 'Assets/Scenes/main.unity'
SETTINGS = (
    'ProjectSettings', 'GraphicsSettings', 'TimeManager', 'DynamicsManager',
    'Physics2DSettings', 'TagManager', 'QualitySettings', 'AudioManager', 'InputManager',
)


def inputs(source):
    paths = ['ProjectSettings/' + name + '.asset' for name in SETTINGS]
    root = source / 'Assets'
    if root.resolve() != root or not root.is_dir():
        raise ValueError(f'Expected a local directory at {root}')
    # Swarm and tint scripts use the original brush types at runtime.
    for path in sorted(root.rglob('*')):
        rel = path.relative_to(root)
        if rel.parts[0] in ('Palettes', 'Palettes.meta'):
            continue
        if path.name in ('DefaultBrushReplacement.cs', 'DefaultBrushReplacement.cs.meta'):
            continue  # Empty Editor-only Tile Palette placeholder
        if 'Editor' in rel.parts or path.name == 'Editor.meta':
            continue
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
    if len(paths) != 396 or len(set(paths)) != len(paths) or SCENE not in paths:
        raise ValueError(f'Use Robodash from {COMMIT}, before opening it in Unity.')
    records = []
    for name in paths:
        path = source / name
        if path.resolve() != path or not path.is_file() or path.stat().st_size > 21000000:
            raise ValueError(f'Check the original asset at {name}')
        data = path.read_bytes()
        records.append([name, len(data), sha256(data).hexdigest()])
    if digest(records) != DIGEST:
        raise ValueError('Robodash source mismatch. Use the pinned checkout without changes.')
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
    (lab / 'Inputs' / 'robodash.json').write_text(json.dumps({
        'commit': COMMIT, 'sha256': DIGEST, 'files': sorted(records)
    }, indent=2) + '\n')
