"""Stage local Gem Hunter Match files for the Bubbles validation project.

Pass the project root containing Assets/GemHunterMatch. The game, its art,
and its scripts stay in the local test workspace.
"""
import hashlib
import json
from pathlib import Path


def originals(source, pin):
    base = source.resolve(strict=True)
    names = set()
    for key, digest in pin['files'].items():
        path = base / key
        if not path.is_relative_to(base / 'Assets/GemHunterMatch') or path.resolve() != path:
            raise ValueError('Expected an in-project path for ' + key)
        if path.name in names or not path.is_file() or path.stat().st_size > 512 * 1024:
            raise ValueError('Expected one local file for ' + key)
        names.add(path.name)
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError('Gem Hunter Match version mismatch in ' + key)
        yield path.name, data


def stage(source, lab):
    directory = Path(__file__).resolve().parents[1] / 'Validation'
    pin = json.loads((directory / 'effect-pool.json').read_bytes())
    for name, body in originals(source, pin):
        with (lab / 'Assets' / name).open('xb') as f:
            f.write(body)
