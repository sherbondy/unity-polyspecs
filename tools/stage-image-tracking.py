"""Mount the two unmodified Unity AR Foundation demo scripts in an isolated player."""
import hashlib
import json
from pathlib import Path


def originals(source, pin):
    base = source.resolve(strict=True)
    for name in ('NumberManager.cs', 'ImageTrackingObjectManager.cs'):
        key = 'Assets/ImageTracking/Scripts/' + name
        path = base / key
        if path.resolve() != path or not path.is_file() or path.stat().st_size > 65536:
            raise ValueError('Expected an original AR Foundation demo file ' + key)
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() != pin['files'][key]:
            raise ValueError('Check the revision of ' + key)
        yield name, data


def stage(source, lab):
    base = Path(__file__).resolve().parents[1] / 'Validation'
    pin = json.loads((base / 'image-tracking.json').read_bytes())
    if json.loads((base / 'projects.lock.json').read_bytes())[pin['project']] != pin['revision']:
        raise ValueError('AR Foundation demo revision changed')
    for name, body in originals(source, pin):
        with (lab / 'Assets' / name).open('xb') as f:
            f.write(body)
