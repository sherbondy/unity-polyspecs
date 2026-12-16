"""Record independent macOS player references in a local, disposable ClothLab."""
import argparse
from hashlib import sha256
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]


def record(lab, settings=False):
    folder = lab / 'Builds'
    if (lab.name != 'ClothLab' or lab.resolve() != lab or not lab.is_relative_to(ROOT / '.work') or
            not (lab / 'ProjectSettings/ProjectVersion.txt').is_file() or folder.resolve() != folder):
        raise ValueError('Use the disposable ClothLab project inside .work.')
    tag = 'clothapi' if settings else 'fabric'
    path = Path((folder / ('latest-' + tag + '.txt')).read_text().strip())
    app = path / 'Fabric.app/Contents/MacOS/ClothLab'
    if (path.parent != folder or not re.fullmatch('ClothPlayer-[a-f0-9]{32}', path.name) or
            not app.is_file() or app.resolve() != app):
        raise ValueError('Build the reference player first.')
    for rate in (('api',) if settings else ('50', '30', '60', '90')):
        capture = folder / ('ClothReference-' + rate + '.bin')
        log = capture.with_suffix('.log')
        if any(p.exists() and not p.is_file() or p.is_symlink() for p in (capture, log)):
            raise ValueError('Unexpected output path.')
        with TemporaryDirectory(dir=folder) as tmp:
            args = [str(app), '-batchmode', '-force-metal', '-screen-fullscreen', '0',
                    '-screen-width', '640', '-screen-height', '480', '-logFile', str(log)]
            if not settings:
                args.extend(['-testFPS', rate])
            previous = None
            for _ in range(2):
                # Require a new file and an identical second run for every rate.
                capture.unlink(missing_ok=True)
                log.unlink(missing_ok=True)
                subprocess.run(args, cwd=tmp, check=True, timeout=140, stdout=subprocess.DEVNULL)
                prefix = 'Cloth commands | ' if settings else 'Cloth reference | '
                lines = [s for s in log.read_text().splitlines() if s.startswith(prefix)]
                if (len(lines) != 1 or ' | Metal | ' not in lines[0] or
                        not lines[0].endswith(' | 110 frames | 0 errors')):
                    raise ValueError('Check reference log ' + str(log))
                digest = sha256(capture.read_bytes()).hexdigest()
                if previous and previous != digest:
                    raise ValueError('Non-repeatable reference at ' + rate)
                previous = digest
            print(rate, digest, lines[0], flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('lab', type=Path)
    args = parser.parse_args()
    for settings in (False, True):
        record(args.lab.absolute(), settings)
