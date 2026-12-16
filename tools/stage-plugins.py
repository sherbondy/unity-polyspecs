#!/usr/bin/env python3
"""Prepare the isolated macOS validation project. Run before Unity imports Plugins."""
from pathlib import Path
import hashlib
import shutil
import subprocess
import tempfile
import urllib.request

root = Path(__file__).resolve().parents[1]
lab = root / '.work/SampleLab/Assets'
dest = lab / 'Plugins'
units = root / 'Validation/Native'
# Upstream v0.8.3. Keep the archive out of the SDK and release files.
revision = 'e626a72bc2321cd320e953a0ccf1584cad60f363'
pins = {
    'xxhash.c': '5c3591fe6e6c86a619eb26760e9520e37a6fd5152882ab5ad93f912e2a855966',
    'xxhash.h': '17973c0dc49d9854ca26caa191f0e12f7a424b68858d9a78de3860d959d85e4b',
    'LICENSE': '6ffedbc0f7878612d2b23589f1ff2ab15633e1df7963a5d9fc750ec5500c7e7a',
}


def stage():
    if dest.exists() or not (lab / 'CanvasLab').is_dir() or lab.resolve() != lab:
        raise SystemExit('Use the initial SampleLab with no Assets/Plugins folder.')
    with tempfile.TemporaryDirectory(prefix='poly-imports-', dir=root / '.work') as temp:
        target = Path(temp) / 'Plugins'
        (target / 'xxhash').mkdir(parents=True)
        (target / 'OSX').mkdir()
        for path, digest in pins.items():
            url = f'https://raw.githubusercontent.com/Cyan4973/xxHash/{revision}/{path}'
            with urllib.request.urlopen(url, timeout=30) as response:
                data = response.read(512 * 1024)
            if hashlib.sha256(data).hexdigest() != digest:
                raise ValueError('Unexpected content in ' + path)
            (target / 'xxhash' / path).write_bytes(data)
        for path in ['average.cpp', 'trailmath.c', 'ranges.c']:
            shutil.copyfile(units / path, target / path)
        for path in ['trailmath.c', 'average.cpp', 'ranges.c', 'xxhash/xxhash.c']:
            src = target / path
            tool = ['clang++', '-std=c++17'] if src.suffix == '.cpp' else ['clang', '-std=c17']
            subprocess.run(tool + ['-dynamiclib', '-O2', '-o', target / 'OSX' / f'lib{src.stem}.dylib', src],
                           check=True)
        target.rename(dest)


if __name__ == '__main__':
    stage()
