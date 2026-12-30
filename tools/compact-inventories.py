"""Reclaim space in closed Unity 6.7 validation projects. Dry run by default."""
from argparse import ArgumentParser
import gzip
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import shutil
import stat
from tempfile import NamedTemporaryFile

ROOT = Path(__file__).resolve().parents[1] / '.work/Unity67'
CHUNK = 1024 * 1024


def fingerprint(stream):
    h = sha256()
    for block in iter(lambda: stream.read(CHUNK), b''):
        h.update(block)
    return h.digest()


def snapshot(path):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or path.resolve() != path or info.st_nlink != 1:
        raise ValueError(f'Expected a private regular file at {path}')
    return info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns


def compact(root, lab, apply=False):
    if not re.fullmatch('[A-Za-z][A-Za-z0-9_-]*', lab):
        raise ValueError('Expected a project name')
    project = root / lab
    source = project / 'Builds' / f'api-{lab}.tsv'
    summary = source.with_suffix('.tsv.json')
    archive = source.with_suffix('.tsv.gz')
    lock = project / 'Temp/UnityLockfile'

    def inputs():
        if lock.exists() or lock.is_symlink() or (project / '.keep').exists():
            raise ValueError(f'{lab} is open or marked for retention')
        return snapshot(source), snapshot(summary)

    before = inputs()
    size = before[0][1]
    info = json.loads(summary.read_bytes())
    if not (info['lab'] == lab and info['size'] == size and size > 0
            and info['compiled'] == info['sources'] > 0 and info['assemblies'] > 0
            and info['target'] == 'StandaloneOSX' and info['unity'].startswith('6000.7.')):
        raise ValueError(f'Incomplete or unrelated inventory for {lab}')
    if not apply:
        return size
    # Use a sibling file. A crash or full disk leaves the source usable.
    created = False
    if not archive.exists() and not archive.is_symlink():
        with NamedTemporaryFile(dir=source.parent) as temp:
            with source.open('rb') as data, gzip.GzipFile(
                    fileobj=temp, filename='', mode='wb', compresslevel=3, mtime=0) as writer:
                shutil.copyfileobj(data, writer, CHUNK)
            temp.flush()
            os.fsync(temp.fileno())
            with source.open('rb') as data, gzip.open(temp.name) as reader:
                if fingerprint(data) != fingerprint(reader):
                    raise ValueError(f'Archive verification failed for {lab}')
            if inputs() != before:
                raise ValueError(f'Project changed during compression of {lab}')
            # The exclusive link also protects an archive created by another process.
            os.link(temp.name, archive)
            created = True
    mark = snapshot(archive)
    if not created:
        with source.open('rb') as data, gzip.open(archive) as reader:
            if fingerprint(data) != fingerprint(reader):
                raise ValueError(f'Existing archive differs for {lab}. Both files retained.')
    if inputs() != before or snapshot(archive) != mark:
        raise ValueError(f'Inputs changed for {lab}')
    source.unlink()
    return size - mark[1]


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('projects', nargs='+', help='Names under .work/Unity67')
    parser.add_argument('--apply', action='store_true', help='Verify compressed copies and remove redundant TSV files')
    args = parser.parse_args()
    size = sum(compact(ROOT, name, args.apply) for name in dict.fromkeys(args.projects))
    print(size, 'bytes reclaimed' if args.apply else 'bytes of candidate inventories')


if __name__ == '__main__':
    main()
