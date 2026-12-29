"""Prepare the local URP 17.7 UI Toolkit shader examples for Pigment.

Take a Shader Graph package directory from a Unity 6.7 project. Keep the
original GUIDs for referenced subgraphs. Package templates resolve through
the project's existing Shader Graph dependency.
"""
from pathlib import Path
import hashlib
import json


def originals(source, pin):
    base = source.resolve(strict=True)
    metadata = json.loads((base / 'package.json').read_bytes())
    if (metadata['name'], metadata['version']) != (pin['package'], pin['version']):
        raise ValueError('Check the local Shader Graph version')
    for key, digest in pin['files'].items():
        path = base / key
        relative = Path(key)
        if (relative.is_absolute() or '..' in relative.parts or relative.parts[0] not in
                ('Samples~', 'GraphTemplates') or path.resolve(strict=True) != path):
            raise ValueError('Check the local asset path for ' + key)
        if not path.is_file() or path.stat().st_size > 2 * 1024 * 1024:
            raise ValueError('Expected one Shader Graph asset for ' + key)
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError('Shader Graph version mismatch for ' + key)
        if relative.parts[0] == 'Samples~':
            yield str(relative.relative_to('Samples~')), data


def stage(source, lab):
    directory = Path(__file__).resolve().parents[1] / 'Validation'
    pin = json.loads((directory / 'ui-shaders.json').read_bytes())
    for name, body in originals(source, pin):
        path = lab / 'Assets' / 'Pigment' / name
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open('xb') as f:
            f.write(body)
