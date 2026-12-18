"""Build the optional font engine for imported TrueType and OpenType fonts."""
import argparse
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import sys

SRC = Path(__file__).resolve().parent
PIN = '0a0221a1347e2f1e07c395263540026e9a0aa7c7'
REMOTE = 'https://github.com/freetype/freetype.git'


def git(path, *args):
    return subprocess.check_output(['git', '-C', path, *args]).decode().strip()


def prepare(root):
    if not root.exists():
        root.mkdir(parents=True)
        git(root, 'init', '--quiet')
        git(root, 'remote', 'add', 'origin', REMOTE)
        git(root, 'fetch', '--depth=1', 'origin', PIN)
        git(root, 'checkout', '--quiet', '--detach', PIN)
    if git(root, 'rev-parse', 'HEAD') != PIN or git(root, 'remote', 'get-url', 'origin') != REMOTE:
        raise ValueError('Use the pinned FreeType checkout or a new work directory.')
    if git(root, 'status', '--short', '--untracked-files=all'):
        raise ValueError('Expected an unmodified FreeType checkout.')
    notice = (SRC.parent/'Tools~'/'freetype-LICENSE.txt').read_text()
    if (root/'docs'/'FTL.TXT').read_text() not in notice:
        raise ValueError('Check the FreeType redistribution notice.')
    for name in ['base/fthash.c', 'autofit/ft-hb-ft.c', 'autofit/hb-script-list.h']:
        payload = (root/'src'/name).read_text()
        start = payload.rindex('/*', 0, payload.index('Copyright'))
        if payload[start:payload.index('*/', start)+2] not in notice:
            raise ValueError('Missing attribution for '+name)


BIDI_PIN = 'ad1e91b4fc0f70480bd817931c05699837b1b7fb'
BIDI_REMOTE = 'https://github.com/Tehreer/SheenBidi.git'


def prepare_bidi(root):
    if not root.exists():
        root.mkdir(parents=True)
        git(root, 'init', '--quiet')
        git(root, 'remote', 'add', 'origin', BIDI_REMOTE)
        git(root, 'fetch', '--depth=1', 'origin', BIDI_PIN)
        git(root, 'checkout', '--quiet', '--detach', BIDI_PIN)
    if git(root, 'rev-parse', 'HEAD') != BIDI_PIN or git(root, 'remote', 'get-url', 'origin') != BIDI_REMOTE:
        raise ValueError('Use the pinned SheenBidi checkout or a new work directory.')
    if git(root, 'status', '--short', '--untracked-files=all'):
        raise ValueError('Expected an unmodified SheenBidi checkout.')
    notice = (SRC.parent/'Tools~'/'sheenbidi-LICENSE.txt').read_text()
    for name in ['NOTICE', 'LICENSE']:
        if (root/name).read_text() not in notice:
            raise ValueError('Check the SheenBidi redistribution notice for '+name)


HB_PIN = 'ed51d202cfd0c29372d3ee056eb0dc715688a410'
HB_REMOTE = 'https://github.com/harfbuzz/harfbuzz.git'


def prepare_shaper(root):
    if not root.exists():
        root.mkdir(parents=True)
        git(root, 'init', '--quiet')
        git(root, 'remote', 'add', 'origin', HB_REMOTE)
        git(root, 'fetch', '--depth=1', 'origin', HB_PIN)
        git(root, 'checkout', '--quiet', '--detach', HB_PIN)
    if git(root, 'rev-parse', 'HEAD') != HB_PIN or git(root, 'remote', 'get-url', 'origin') != HB_REMOTE:
        raise ValueError('Use the pinned HarfBuzz checkout or a new work directory.')
    if git(root, 'status', '--short', '--untracked-files=all'):
        raise ValueError('Expected an unmodified HarfBuzz checkout.')
    notice = (SRC.parent/'Tools~'/'harfbuzz-LICENSE.txt').read_text()
    for name in ['COPYING', 'src/ms-use/COPYING']:
        if (root/name).read_text() not in notice:
            raise ValueError('Check the HarfBuzz redistribution notice for '+name)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('work', type=Path)
    parser.add_argument('--source', type=Path)
    parser.add_argument('--harfbuzz', type=Path)
    parser.add_argument('--bidi', type=Path)
    parser.add_argument('--test-font', type=Path, help='Local test TTF or OTF, never bundled')
    parser.add_argument('--ndk', type=Path, default=os.getenv('SPECS_NDK', str(Path.home()/'SpecsNDK/ndk')))
    parser.add_argument('--targets', nargs='+', choices=['host', 'Clang', 'Simulator-macOS'])
    parser.add_argument('--node-include', type=Path, help='Optional node_api.h directory for offline replay')
    parser.add_argument('--jobs', type=int, default=4)
    parser.add_argument('--install', action='store_true')
    args = parser.parse_args()
    work = args.work.resolve()
    root = args.source.resolve() if args.source else work/'FreeType'
    if SRC.parent in work.parents or work == SRC.parent or SRC.parent in root.parents:
        raise ValueError('Build outside the Unity package.')
    targets = args.targets or ['host', 'Clang'] + (['Simulator-macOS'] if sys.platform == 'darwin' else [])
    if args.install and set(targets) != {'host', 'Clang', 'Simulator-macOS'}:
        raise ValueError('Run both target builds and host tests before installing.')
    shaper = args.harfbuzz.resolve() if args.harfbuzz else work/'HarfBuzz'
    if SRC.parent in shaper.parents or shaper == SRC.parent:
        raise ValueError('Keep dependency checkouts outside the Unity package.')
    prepare(root)
    prepare_shaper(shaper)
    bidi = args.bidi.resolve() if args.bidi else work/'SheenBidi'
    if SRC.parent in bidi.parents or bidi == SRC.parent:
        raise ValueError('Keep dependency checkouts outside the Unity package.')
    prepare_bidi(bidi)
    files = []
    for target in targets:
        out = work/target
        configure = ['cmake', '-S', SRC/'text', '-B', out, '-DPOLYSPECS_FREETYPE_ROOT='+str(root), '-DCMAKE_BUILD_TYPE=MinSizeRel']
        configure.append('-DPOLYSPECS_BIDI_ROOT='+str(bidi))
        configure.append('-DPOLYSPECS_HARFBUZZ_ROOT='+str(shaper))
        if target != 'host':
            toolchain = args.ndk.resolve()/('SpecsNDK-Toolchain-'+target+'.cmake')
            configure.append('-DCMAKE_TOOLCHAIN_FILE='+str(toolchain))
        elif args.node_include:
            configure.append('-DPOLYSPECS_NODE_INCLUDE='+str(args.node_include.resolve()))
        subprocess.run(configure, check=True)
        subprocess.run(['cmake', '--build', out, '--parallel', str(args.jobs)], check=True)
        if target == 'host':
            subprocess.run(['ctest', '--test-dir', out, '--output-on-failure'], check=True)
            if args.test_font:
                subprocess.run([out/'font_test', args.test_font.resolve()], check=True)
            continue
        file = out/('libpolyspecstext.so' if target == 'Clang' else 'libpolyspecstext.dylib')
        payload = file.read_bytes()
        prefixes = (bytes(Path.home().parent) + b'/', bytes(SRC), bytes(root), bytes(work), bytes(shaper), bytes(bidi))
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
