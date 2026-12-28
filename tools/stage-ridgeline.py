"""Stage the Starter Assets Playground shipped in Unity's ClientDriven example.

Only the user's local checkout supplies the scene and game. Verify every
runtime input before copying it into the private player lab. Neither the
optional package installer nor any other Editor extension is needed.
"""
from hashlib import sha256
from pathlib import Path
import json

COMMIT = '215156271b77e451c36a90410dee8a641e3e89b9'
DIGEST = 'b33d8699a65daa2ac1f3f2a01332fe8175bf5684c1d91a5a74ac1a0d5693c228'
SCENE = 'Assets/StarterAssets/ThirdPersonController/Scenes/Playground.unity'
SETTINGS = (
    'ProjectSettings', 'GraphicsSettings', 'TimeManager', 'DynamicsManager',
    'Physics2DSettings', 'TagManager', 'QualitySettings', 'AudioManager', 'InputManager',
)


def inputs(source):
    paths = ['ProjectSettings/' + name + '.asset' for name in SETTINGS]
    settings = 'Assets/UniversalRenderPipelineGlobalSettings.asset'
    paths.extend((settings, settings + '.meta'))
    for folder in ('Assets/StarterAssets', 'Assets/URP'):
        paths.append(folder + '.meta')
        root = source / folder
        if root.resolve() != root or not root.is_dir():
            raise ValueError(f'Expected a local directory at {root}')
        for path in sorted(root.rglob('*')):
            name = path.relative_to(source).as_posix()
            if name == 'Assets/StarterAssets/Editor.meta' or 'Editor' in path.relative_to(root).parts:
                continue
            if path.is_symlink():
                raise ValueError(f'Unexpected symlink at {name}')
            if path.is_file():
                paths.append(name)
    return paths


def digest(records):
    return sha256(json.dumps(sorted(records), separators=(',', ':')).encode()).hexdigest()


def stage(source, lab):
    source = Path(source).resolve(strict=True)
    paths = inputs(source)
    if len(paths) != 287 or len(set(paths)) != len(paths) or SCENE not in paths:
        raise ValueError(f'Use Basic/ClientDriven from {COMMIT}, before opening it in Unity.')
    records = []
    for name in paths:
        path = source / name
        if path.resolve() != path or not path.is_file() or path.stat().st_size > 21000000:
            raise ValueError(f'Check the original asset at {name}')
        data = path.read_bytes()
        records.append([name, len(data), sha256(data).hexdigest()])
    if digest(records) != DIGEST:
        raise ValueError('Starter Assets source mismatch. Use the pinned checkout without changes.')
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
    (lab / 'Inputs' / 'starter-assets.json').write_text(json.dumps({
        'commit': COMMIT, 'sha256': DIGEST, 'files': sorted(records)
    }, indent=2) + '\n')
