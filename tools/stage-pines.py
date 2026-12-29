"""Prepare the single-player SampleScene from the Unity 2D platformer repository.

Use an unmodified local checkout. This benchmark leaves the networking
tutorials and music out. It uses the original input map, scripts, artwork,
physics settings and gameplay sound effects.
"""
from hashlib import sha256
from pathlib import Path
import json

COMMIT = '5958c09cf8b6375ff685fa43c9e3038cf6c3c178'
DIGEST = 'bb8c4535173046a19a340e2fbaaca169a28307b9cc46da8899e1b8e458fb20df'
SCENE = 'Assets/Scenes/SampleScene.unity'
SETTINGS = (
    'ProjectSettings', 'GraphicsSettings', 'TimeManager', 'DynamicsManager', 'Physics2DSettings',
    'TagManager', 'QualitySettings', 'AudioManager', 'InputManager', 'EditorBuildSettings',
    'URPProjectSettings',
)
SOUNDS = ('Collectable', 'Death', 'Hurt', 'LandOnEnemy', 'LandOnGround', 'Walk01', 'Walk02', 'jump')


def inputs(source):
    paths = ['ProjectSettings/' + name + '.asset' for name in SETTINGS]
    settings = 'Assets/UniversalRenderPipelineGlobalSettings.asset'
    paths.extend((settings, settings + '.meta', 'Assets/Audio.meta'))
    for cue in SOUNDS:
        path = 'Assets/Audio/' + cue + '.wav'
        paths.extend((path, path + '.meta'))
    for name in ('Scripts', 'Scenes', 'Character', 'Environment', 'Tiles', 'Prefabs',
                 'Rendering', 'Settings', 'TextMesh Pro'):
        folder = 'Assets/' + name
        paths.append(folder + '.meta')
        root = source / folder
        if root.resolve() != root or not root.is_dir():
            raise ValueError(f'Expected a local directory at {root}')
        for path in sorted(root.rglob('*')):
            relative = path.relative_to(root)
            if relative.parts[0] in ('Build Profiles', 'Build Profiles.meta'):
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
    if len(paths) != 408 or len(set(paths)) != len(paths) or SCENE not in paths:
        raise ValueError(f'Use the platformer project from {COMMIT}, before opening it in Unity.')
    records = []
    for name in paths:
        path = source / name
        if path.resolve() != path or not path.is_file() or path.stat().st_size > 21000000:
            raise ValueError(f'Check the original asset at {name}')
        data = path.read_bytes()
        records.append([name, len(data), sha256(data).hexdigest()])
    if digest(records) != DIGEST:
        raise ValueError('Platformer source mismatch. Use the pinned checkout without changes.')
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
    (lab / 'Inputs' / 'platformer.json').write_text(json.dumps({
        'commit': COMMIT, 'sha256': DIGEST, 'files': sorted(records)
    }, indent=2) + '\n')
