"""Run release checks in disposable storage and retire superseded validation exports.

Run after closing old previews and stopping exporters. Use --keep to pin
an older run in addition to the latest pointers or place a .keep file in it.
"""

from argparse import ArgumentParser, REMAINDER
from hashlib import sha256
from io import BytesIO
import json
import os
import re
from stat import S_ISREG
from zipfile import ZipFile
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]


def prepare_kit(downloads, folder):
    """Unpack just the current, verified downloads inside one trial."""
    def get(name):
        file = downloads / name
        if file.resolve() != file or not file.is_file():
            raise ValueError('Expected a local download ' + name)
        return file.read_bytes()

    info = json.loads(get('packages.json'))
    version = info['version']
    if not re.fullmatch(r'\d+\.\d+\.\d+', version):
        raise ValueError('Invalid release version')
    sdk = folder / 'SDK'
    project = folder / 'PolySpecsArcade'
    sdk.mkdir()
    project.mkdir()

    def unpack(row, key, name, prefix, out):
        if row[key] != name:
            raise ValueError('Unexpected kit filename')
        blob = get(name)
        if len(blob) != row['bytes'] or sha256(blob).hexdigest() != row['sha256']:
            raise ValueError('Download checksum mismatch for ' + name)
        with ZipFile(BytesIO(blob)) as archive:
            for entry in archive.infolist():
                path = entry.filename
                if (not path.startswith(prefix) or '\\' in path or ':' in path
                        or any(p in ('', '.', '..') for p in path.split('/'))
                        or not S_ISREG(entry.external_attr >> 16)):
                    raise ValueError('Unexpected entry ' + path)
                target = out / path[len(prefix):]
                if target.resolve() != target or out not in target.parents:
                    raise ValueError('Unexpected file location ' + path)
                target.parent.mkdir(parents=True, exist_ok=True)
                with target.open('xb') as output:
                    output.write(archive.read(entry))
                if entry.external_attr >> 16 & 0o111:
                    if not path.startswith("PolySpecsArcade/Packages/com.polyspecs.bridge/Native~/"):
                        raise ValueError('Unexpected executable in kit ' + path)
                    target.chmod(0o755)

    unpack(info, 'bundle', 'polyspecs-' + version + '.zip', '', sdk)
    unpack(info['starter'], 'file', 'polyspecs-arcade-' + version + '.zip', project.name + '/', project)
    if [r['name'] for r in info['packages']] != ['com.polyspecs.' + n for n in ('bridge', 'xr', 'samples')]:
        raise ValueError('Unexpected package set')
    for package in info['packages']:
        name = package['name']
        filename = name + '-' + version + '.tgz'
        if package['file'] != filename or package['version'] != version:
            raise ValueError('Unexpected SDK package ' + name)
        tgz = (sdk / filename).read_bytes()
        embedded = json.loads((project / 'Packages' / name / 'package.json').read_text())
        if (len(tgz) != package['bytes'] or sha256(tgz).hexdigest() != package['sha256']
                or embedded['version'] != version or embedded['name'] != name):
            raise ValueError('Package mismatch for ' + name)
    return dict(POLYSPECS_SDK=str(sdk), POLYSPECS_ARCADE=str(project))


def verify(keep, run=subprocess.run, trial=None, kit=False):
    work = ROOT / '.work'
    if work.resolve() != work:
        raise ValueError('Expected project-local scratch storage')
    work.mkdir(exist_ok=True)
    python = [sys.executable, '-B']
    sweep = python + ['tools/clean-validation.py', '--apply', '--playground', '--minutes', '0']
    for path in keep:
        sweep.extend(['--keep', str(path.resolve(strict=True))])
    steps = [trial] if trial else [
        python + ['tools/parity.py', '--history', '--open'],
        ['npm', 'test'],
        ['npm', 'run', 'build:docs'],
        ['npm', 'run', 'check:docs']
    ]
    run(sweep, cwd=ROOT, check=True)
    try:
        with TemporaryDirectory(prefix='release-', dir=work) as temp:
            # Changes only apply to this release check and child processes.
            env = dict(os.environ, TMPDIR=temp, TMP=temp, TEMP=temp, POLYSPECS_SCRATCH=temp)
            if kit:
                env.update(prepare_kit(ROOT / 'docs/dist/downloads', Path(temp)))
            for command in steps:
                run(command, cwd=ROOT, env=env, check=True)
    finally:
        run(sweep, cwd=ROOT, check=True)


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--keep', type=Path, action='append', default=[], help='Protect an additional project or export.')
    parser.add_argument('--kit', action='store_true', help='Extract the current SDK and Arcade for the trial command.')
    parser.add_argument('--trial', nargs=REMAINDER, help='Run one synchronous test command in place of the full suite.')
    args = parser.parse_args()
    if args.trial == [] or (args.kit and not args.trial):
        parser.error('Specify the command to run in disposable storage')
    verify(args.keep, trial=args.trial, kit=args.kit)
