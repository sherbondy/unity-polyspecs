"""Build the optional runtime navigation baker. Baked-only Lenses omit this module."""
import argparse
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import sys

SRC = Path(__file__).resolve().parent
PIN = '6dc1667f580357e8a2154c28b7867bea7e8ad3a7'
REMOTE = 'https://github.com/recastnavigation/recastnavigation.git'


def git(path, *args):
    return subprocess.check_output(['git', '-C', path, *args]).decode().strip()


def prepare(root):
    if not root.exists():
        root.mkdir(parents=True)
        git(root, 'init', '--quiet')
        git(root, 'remote', 'add', 'origin', REMOTE)
        git(root, 'sparse-checkout', 'set', 'Recast/Include', 'Recast/Source')
        git(root, 'fetch', '--depth=1', '--filter=blob:none', 'origin', PIN)
        git(root, 'checkout', '--quiet', '--detach', PIN)
    if git(root, 'rev-parse', 'HEAD') != PIN or git(root, 'remote', 'get-url', 'origin') != REMOTE:
        raise ValueError('Use the pinned Recast checkout or a new work directory.')
    if git(root, 'status', '--short', '--untracked-files=all'):
        raise ValueError('Expected an unmodified Recast checkout.')
    if (root / 'License.txt').read_text().rstrip('\n') != (SRC.parent / 'Tools~/recast-LICENSE.txt').read_text().rstrip('\n'):
        raise ValueError('Check the Recast redistribution notice.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('work', type=Path)
    parser.add_argument('--source', type=Path)
    parser.add_argument('--ndk', type=Path, default=os.getenv('SPECS_NDK', str(Path.home()/'SpecsNDK/ndk')))
    parser.add_argument('--targets', nargs='+', choices=['host', 'Clang', 'Simulator-macOS'])
    parser.add_argument('--node-include', type=Path, help='Optional node_api.h directory for offline replay')
    parser.add_argument('--jobs', type=int, default=4)
    parser.add_argument('--install', action='store_true')
    args = parser.parse_args()
    work = args.work.resolve()
    root = args.source.resolve() if args.source else work/'Recast'
    if SRC.parent in work.parents or work == SRC.parent or SRC.parent in root.parents:
        raise ValueError('Build outside the Unity package.')
    targets = args.targets or ['host', 'Clang'] + (['Simulator-macOS'] if sys.platform == 'darwin' else [])
    if args.install and set(targets) != {'host', 'Clang', 'Simulator-macOS'}:
        raise ValueError('Run both target builds and host tests before installing.')
    prepare(root)
    files = []
    for target in targets:
        out = work/target
        configure = ['cmake', '-S', SRC/'navigation', '-B', out, '-DPOLYSPECS_RECAST_ROOT='+str(root), '-DCMAKE_BUILD_TYPE=MinSizeRel']
        if target != 'host':
            toolchain = args.ndk.resolve()/('SpecsNDK-Toolchain-'+target+'.cmake')
            configure.append('-DCMAKE_TOOLCHAIN_FILE='+str(toolchain))
        elif args.node_include:
            configure.append('-DPOLYSPECS_NODE_INCLUDE='+str(args.node_include.resolve()))
        subprocess.run(configure, check=True)
        subprocess.run(['cmake', '--build', out, '--parallel', str(args.jobs)], check=True)
        if target == 'host':
            subprocess.run(['ctest', '--test-dir', out, '--output-on-failure'], check=True)
            continue
        file = out/('libpolyspecsnav.so' if target == 'Clang' else 'libpolyspecsnav.dylib')
        payload = file.read_bytes()
        prefixes = (bytes(Path.home().parent) + b'/', bytes(SRC), bytes(root), bytes(work))
        if any(p in payload for p in prefixes if len(p) > 2):
            raise ValueError('Local build paths remain in '+file.name)
        print(file.name, len(payload), hashlib.sha256(payload).hexdigest())
        files.append(file)
    if args.install:
        dest = SRC/'prebuilt'
        dest.mkdir(parents=True, exist_ok=True)
        for file in files:
            shutil.copyfile(file, dest/file.name)


if __name__ == '__main__':
    main()
