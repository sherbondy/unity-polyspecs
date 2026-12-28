"""Verify a local VR Alchemy Lab checkout before staging a private texture test."""
from hashlib import sha256
from pathlib import Path
import json

COMMIT = 'bf249633650c9c7015561d8237b455fc330f502d'
DIGEST = 'b2c1efa742d3957a61b8eb8a3746943f8ff8b5fdc7fbfba0b57531eb038c1953'
FILES = ('Scripts/LiquidDropUpdater.cs', 'Graph/Materials/Shaders/LiquidDrop.shader',
         'Graph/Materials/CustomRenderTexture/CauldronFlowMap.shader')


def stage(source, lab):
    source = Path(source).resolve(strict=True)
    payload, records = {}, []
    for name in FILES:
        for suffix in ('', '.meta'):
            file = 'Assets/' + name + suffix
            path = source / file
            if path.resolve() != path or not path.is_file() or path.stat().st_size > 65536:
                raise ValueError(f'Expected the original {file} at revision {COMMIT}')
            data = payload[file] = path.read_bytes()
            records.append([file, len(data), sha256(data).hexdigest()])
    if sha256(json.dumps(sorted(records), separators=(',', ':')).encode()).hexdigest() != DIGEST:
        raise ValueError(f'Expected VR Alchemy Lab revision {COMMIT} without changes.')
    for name, data in payload.items():
        dst = lab / name
        if dst.absolute() != dst.resolve():
            raise ValueError(f'Unexpected link in {name}')
        dst.parent.mkdir(parents=True, exist_ok=True)
        with dst.open('xb') as handle:
            handle.write(data)
    (lab / 'Inputs/vr-alchemy.json').write_text(json.dumps({
        'commit': COMMIT, 'sha256': DIGEST, 'files': sorted(records)
    }, indent=2) + '\n')
