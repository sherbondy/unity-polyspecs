"""Build the optional 3D native module from the pinned, CPU-only PhysX SDK.

Run from a writable work directory, outside the package. Prerequisites are
Git, Python 3, CMake and the SPECS NDK. CPU tests can also run without the NDK.
Use --install only in a source checkout when preparing new prebuilt binaries.
"""
import argparse
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import sys

SRC = Path(__file__).resolve().parent
PIN = 'a2c0428acab643e60618c681b501e86f7fd558cc'
REMOTE = 'https://github.com/NVIDIAGameWorks/PhysX.git'
NEON = 'physx/source/foundation/include/unix/neon/PsUnixNeonInlineAoS.h'
PATCHED = '8aab2fd54d7ab631b2f16cc2e90c1906918a76fb67ca78abd48ac88256af172a'


def git(path, *args):
    return subprocess.check_output(['git', '-C', path, *args]).decode().strip()


def prepare(root):
    if not root.exists():
        root.mkdir(parents=True)
        git(root, 'init', '--quiet')
        git(root, 'remote', 'add', 'origin', REMOTE)
        git(root, 'sparse-checkout', 'set', 'physx/include', 'physx/source', 'pxshared/include')
        git(root, 'fetch', '--depth=1', '--filter=blob:none', 'origin', PIN)
        git(root, 'checkout', '--quiet', '--detach', PIN)
    if git(root, 'rev-parse', 'HEAD') != PIN or git(root, 'remote', 'get-url', 'origin') != REMOTE:
        raise ValueError('Use a new cache directory or the pinned PhysX checkout.')
    changes = git(root, 'status', '--short', '--untracked-files=all')
    if changes and changes != 'M ' + NEON:
        raise ValueError('Unexpected changes under ' + str(root))
    if (root/'LICENSE.md').read_bytes() != (SRC.parent/'Tools~/physx-LICENSE.txt').read_bytes():
        raise ValueError('Check the PhysX redistribution notice.')
    path = root/NEON
    source = path.read_bytes()
    if hashlib.sha256(source).hexdigest() == PATCHED:
        return
    # Clang validates even an unreachable SIMD lane in the template. Select
    # the existing constant-lane branch for Clang as well as UWP.
    key = b'V4SplatElement(Vec4V a)\n{\n#if PX_UWP'
    adjusted = source.replace(key, key + b' || PX_CLANG')
    if hashlib.sha256(adjusted).hexdigest() != PATCHED:
        raise ValueError('Unexpected SIMD header revision.')
    path.write_bytes(adjusted)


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
    root = args.source.resolve() if args.source else work/'physx'
    if SRC.parent in work.parents or work == SRC.parent or SRC.parent in root.parents:
        raise ValueError('Build outside the Unity package.')
    targets = args.targets or ['host', 'Clang'] + (['Simulator-macOS'] if sys.platform == 'darwin' else [])
    if args.install and set(targets) != {'host', 'Clang', 'Simulator-macOS'}:
        raise ValueError('Run both target builds and host tests before installing.')
    prepare(root)
    files = []
    for target in targets:
        out = work/target
        configure = ['cmake', '-S', SRC, '-B', out, '-DPOLYSPECS_PHYSX_ROOT='+str(root), '-DCMAKE_BUILD_TYPE=MinSizeRel']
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
        file = out/('libpolyspecs.so' if target == 'Clang' else 'libpolyspecs.dylib')
        payload = file.read_bytes()
        prefixes = (bytes(Path.home().parent) + b'/', bytes(SRC), bytes(root), bytes(work))
        if any(p in payload for p in prefixes if len(p) > 2):
            raise ValueError('Local build paths remain in '+file.name)
        print(file.name, len(payload), hashlib.sha256(payload).hexdigest())
        files.append(file)
    if args.install:
        dest = SRC/'prebuilt/physx'
        dest.mkdir(parents=True, exist_ok=True)
        for file in files:
            shutil.copyfile(file, dest/file.name)


if __name__ == '__main__':
    main()
