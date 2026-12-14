"""Run release checks in disposable storage and retire superseded validation exports.

Run after closing old previews and stopping exporters. Use --keep to pin
an older run in addition to the latest pointers or place a .keep file in it.
"""

from argparse import ArgumentParser, REMAINDER
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]


def verify(keep, run=subprocess.run, trial=None):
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
            for command in steps:
                run(command, cwd=ROOT, env=env, check=True)
    finally:
        run(sweep, cwd=ROOT, check=True)


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--keep', type=Path, action='append', default=[], help='Protect an additional project or export.')
    parser.add_argument('--trial', nargs=REMAINDER, help='Run one synchronous test command in place of the full suite.')
    args = parser.parse_args()
    if args.trial == []:
        parser.error('Specify the command to run in disposable storage')
    verify(args.keep, trial=args.trial)
