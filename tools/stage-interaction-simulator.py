"""Stage the installed XR Interaction Toolkit simulator and its sprite dependencies."""
import hashlib
import json
from pathlib import Path


def originals(source, pin):
    base = source.resolve(strict=True)
    metadata = json.loads((base / 'package.json').read_bytes())
    if (metadata['name'], metadata['version']) != (pin['package'], pin['version']):
        raise ValueError('Check the local XR Interaction Toolkit version')
    for key, digest in pin['files'].items():
        relative = Path(key)
        path = base / relative
        if (relative.is_absolute() or '..' in relative.parts or len(relative.parts) < 3 or
                relative.parts[0] != 'Samples~' or relative.parts[1] not in
                ('XR Interaction Simulator', 'XR Device Simulator', 'Starter Assets') or
                path.resolve(strict=True) != path or not path.is_file() or path.stat().st_size > 16 * 1024 * 1024):
            raise ValueError('Check the local sample path for ' + key)
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError('Simulator sample mismatch for ' + key)
        yield str(relative.relative_to('Samples~')), data


def stage(source, lab):
    directory = Path(__file__).resolve().parents[1] / 'Validation'
    pin = json.loads((directory / 'interaction-simulator.json').read_bytes())
    for name, body in originals(source, pin):
        path = lab / 'Assets' / 'Trident' / name
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open('xb') as f:
            f.write(body)
