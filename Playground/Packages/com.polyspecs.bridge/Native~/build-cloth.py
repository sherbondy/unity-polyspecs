"""Build the optional CPU cloth solver for SPECS, its simulator and offline checks."""
import argparse
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import sys

SRC = Path(__file__).resolve().parent
PIN = '6e86b1838ae185c527744d475d34777ff69c1b8a'
REMOTE = 'https://github.com/NVIDIAGameWorks/NvCloth.git'


def git(path, *args):
    return subprocess.check_output(['git', '-C', path, *args]).decode().strip()


def prepare(root):
    if not root.exists():
        root.mkdir(parents=True)
        git(root, 'init', '--quiet')
        git(root, 'remote', 'add', 'origin', REMOTE)
        git(root, 'sparse-checkout', 'set', '--no-cone',
            '/NvCloth/license.txt', '/NvCloth/ReleaseNotes.txt', '/NvCloth/include/',
            '/NvCloth/src/', '/NvCloth/extensions/', '/PxShared/include/', '/PxShared/license.txt')
        git(root, 'fetch', '--depth=1', '--filter=blob:none', 'origin', PIN)
        git(root, 'checkout', '--quiet', '--detach', PIN)
    if git(root, 'rev-parse', 'HEAD') != PIN or git(root, 'remote', 'get-url', 'origin') != REMOTE:
        raise ValueError('Use the pinned NvCloth checkout or a new work directory.')
    if git(root, 'status', '--short', '--untracked-files=all'):
        raise ValueError('Expected an unmodified NvCloth checkout.')
    notice = (SRC.parent / 'Tools~/nvcloth-LICENSE.txt').read_bytes()
    license_text = (root/'NvCloth/license.txt').read_bytes()
    if (not license_text or license_text != (root/'PxShared/license.txt').read_bytes()
            or license_text not in notice or PIN.encode() not in notice
            or hashlib.sha256(notice).hexdigest() != 'ee422f1fcab109009d0846b8238d929395dbaaccf0d506d5a32b61771de1b7a4'):
        raise ValueError('Check the NvCloth and PxShared license and file notices.')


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
    root = args.source.resolve() if args.source else work/'NvCloth'
    if SRC.parent in (work, root) or SRC.parent in work.parents or SRC.parent in root.parents:
        raise ValueError('Build outside the Unity package.')
    targets = args.targets or ['host', 'Clang'] + (['Simulator-macOS'] if sys.platform == 'darwin' else [])
    if args.install and set(targets) != {'host', 'Clang', 'Simulator-macOS'}:
        raise ValueError('Run both target builds and host tests before installing.')
    if args.jobs < 1:
        raise ValueError('Specify at least one build job.')
    prepare(root)
    files = []
    for target in targets:
        out = work/target
        configure = ['cmake', '-S', SRC/'cloth', '-B', out, '-DPOLYSPECS_CLOTH_ROOT='+str(root), '-DCMAKE_BUILD_TYPE=MinSizeRel']
        if target != 'host':
            toolchain = args.ndk.resolve()/('SpecsNDK-Toolchain-'+target+'.cmake')
            configure.append('-DCMAKE_TOOLCHAIN_FILE='+str(toolchain))
        elif args.node_include:
            configure.append('-DPOLYSPECS_NODE_INCLUDE='+str(args.node_include.resolve()))
        subprocess.run(configure, check=True)
        subprocess.run(['cmake', '--build', out, '--parallel', str(args.jobs)], check=True)
        if target == 'host':
            subprocess.run(['ctest', '--test-dir', out, '--no-tests=error', '--output-on-failure'], check=True)
            continue
        file = out/('libpolyspecscloth.so' if target == 'Clang' else 'libpolyspecscloth.dylib')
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
