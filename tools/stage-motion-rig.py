"""Stage the installed Cinemachine character, material and two original movements."""
import json
from pathlib import Path
import runpy


def samples(package, root):
    files = root / 'Validation'
    materialize = runpy.run_path(str(root / 'tools/stage-cinemachine-rig.py'))['materialize']
    pin = json.loads((files / 'motion-rig.json').read_bytes())
    catalog = json.loads((files / 'camera-projects.json').read_bytes())
    return materialize(package, pin, catalog)


def stage(source, lab):
    for name, body in samples(source, Path(__file__).resolve().parents[1]):
        dst = lab / name
        dst.parent.mkdir(parents=True, exist_ok=True)
        with dst.open('xb') as asset:
            asset.write(body)
