"""Build and test the host Vorbis encoder and the optional SPECS streaming decoder."""
from argparse import ArgumentParser
from hashlib import sha256
from pathlib import Path, PurePosixPath
import os
import shutil
import subprocess
import sys
import tarfile

SRC = Path(__file__).resolve().parent
# https://xiph.org/downloads/
SOURCES = {
    'libogg': ('1.3.6', '5c8253428e181840cd20d41f3ca16557a9cc04bad4a3d04cce84808677fa1061'),
    'libvorbis': ('1.3.7', 'b33cc4934322bcbf6efcbacf49e3ca01aadbea4114ec9589d1b1e9d20f72954b')
}


def run(*args):
    subprocess.run(args, check=True)


def library(root, name, jobs):
    version, digest = SOURCES[name]
    folder = name + '-' + version
    archive = root / (folder + '.tar.xz')
    if not archive.exists():
        run('curl', '-q', '--proto', '=https', '--proto-redir', '=https', '-fsSL', '--retry', '2',
            '-o', archive, 'https://downloads.xiph.org/releases/' + name[3:] + '/' + archive.name)
    if sha256(archive.read_bytes()).hexdigest() != digest:
        raise ValueError('Unexpected Xiph source ' + archive.name)
    source = root / folder
    with tarfile.open(archive, 'r:xz') as files:
        for item in files:
            if not item.isfile():
                continue
            p = PurePosixPath(item.name)
            if p.parts[0] != folder or '..' in p.parts:
                raise ValueError('Unexpected source layout')
            dest = root / p
            if dest.resolve() != dest:
                raise ValueError('Indirect build input ' + item.name)
            dest.parent.mkdir(parents=True, exist_ok=True)
            data = files.extractfile(item).read()
            if not dest.exists() or dest.read_bytes() != data:
                dest.write_bytes(data)
    if (source/'COPYING').read_bytes() != (SRC.parent/'Tools~'/(name + '-LICENSE.txt')).read_bytes():
        raise ValueError('Update the bundled redistribution notice for ' + name)
    prefix = root/'prefix'
    config = ['-DCMAKE_POLICY_VERSION_MINIMUM=3.5', '-DCMAKE_BUILD_TYPE=MinSizeRel',
              '-DCMAKE_INSTALL_LIBDIR=lib', '-DCMAKE_INSTALL_PREFIX=' + str(prefix),
              '-DBUILD_SHARED_LIBS=OFF', '-DBUILD_TESTING=OFF', '-DINSTALL_DOCS=OFF',
              '-DCMAKE_C_FLAGS=-ffile-prefix-map=' + str(root) + '=audio']
    if sys.platform == 'darwin':
        config.append('-DCMAKE_OSX_DEPLOYMENT_TARGET=12.0')
    if name == 'libvorbis':
        config += ['-DOGG_INCLUDE_DIR=' + str(prefix/'include'), '-DOGG_LIBRARY=' + str(prefix/'lib/libogg.a')]
    run('cmake', '-S', source, '-B', root/name, *config)
    run('cmake', '--build', root/name, '--parallel', str(jobs))
    run('cmake', '--install', root/name)


def check(tool, test, playback, root):
    import math
    import struct
    from tempfile import TemporaryDirectory
    import wave
    with TemporaryDirectory(dir=root, prefix='conversion-') as temp:
        source, target = Path(temp)/'test.wav', Path(temp)/'test.ogg'
        for hz, channels in [(8000, 1), (22050, 2), (24000, 1), (44100, 2), (48000, 2)]:
            with wave.open(str(source), 'wb') as f:
                f.setparams((channels, 2, hz, 0, 'NONE', 'Uncompressed'))
                f.writeframes(b''.join(struct.pack('<h', round(19000 * math.sin(2 * math.pi * tone * i / hz)))
                                       for i in range(hz + 177) for tone in (341, 1051)[:channels]))
            run(tool, source, target, '5')
            first = target.read_bytes()
            run(test, source, target)
            run(playback, source, target)
            run(tool, source, target, '5')
            if first != target.read_bytes() or len(first) >= source.stat().st_size:
                raise ValueError('Expected deterministic, compact output')
        source.write_bytes(source.read_bytes()[:-1])
        if not subprocess.run([tool, source, target, '5'], stderr=subprocess.DEVNULL).returncode:
            raise ValueError('Truncated input was accepted')


def build(root, jobs, install, ndk, targets):
    if jobs < 1:
        raise ValueError('Specify at least one build job')
    if install and set(targets) != {'host', 'Clang', 'Simulator-macOS'}:
        raise ValueError('Build for both targets and test on the host before installation')
    if SRC.parent in root.parents or root == SRC.parent:
        raise ValueError('Build outside the Unity package')
    root.mkdir(exist_ok=True, parents=True)
    for key in SOURCES:
        library(root, key, jobs)
    tool = root/'polysound'
    prefix = root/'prefix'
    darwin = sys.platform == 'darwin'
    libs = [prefix/'lib'/('lib' + name + '.a') for name in ['vorbisenc', 'vorbis', 'ogg']]
    flags = ['-mmacosx-version-min=12.0', '-Wl,-dead_strip', '-Wl,-x'] if darwin else ['-Wl,--gc-sections', '-s']
    run('c++', '-std=c++17', '-Os', '-fvisibility=hidden', '-ffile-prefix-map=' + str(SRC) + '=PolySpecs',
        '-I', prefix/'include', SRC/'audio/encode.cpp', *libs, *flags, '-o', tool)
    test = root/'audio_tests'
    run('c++', '-std=c++17', '-O2', '-I', prefix/'include', SRC/'audio/tests.cpp',
        prefix/'lib/libvorbisfile.a', *libs, '-o', test)
    built = []
    for target in dict.fromkeys(['host'] + targets):
        out = root/target
        args = ['-DPOLYSPECS_AUDIO_ROOT='+str(root), '-DCMAKE_BUILD_TYPE=MinSizeRel']
        if target != 'host':
            args.append('-DCMAKE_TOOLCHAIN_FILE='+str(ndk/('SpecsNDK-Toolchain-'+target+'.cmake')))
        run('cmake', '-S', SRC/'audio', '-B', out, *args)
        run('cmake', '--build', out, '--parallel', str(jobs))
        if target == 'host':
            check(tool, test, out/'audio_playback', root)
            continue
        binary = out/('libpolyspecssound.so' if target == 'Clang' else 'libpolyspecssound.dylib')
        data = binary.read_bytes()
        if any(bytes(path) in data for path in (root, SRC, Path.home(), ndk) if len(bytes(path)) > 3):
            raise ValueError('Local path found in ' + binary.name)
        print(binary.name, len(data), sha256(data).hexdigest())
        built.append(binary)
    data = tool.read_bytes()
    if any(bytes(path) in data for path in (root, SRC, Path.home()) if len(bytes(path)) > 3):
        raise ValueError('Remove local paths before shipping the audio encoder')
    print(tool.name, len(data), sha256(data).hexdigest())
    if install:
        if not darwin or subprocess.check_output(['lipo', '-archs', tool]).strip() != b'arm64':
            raise ValueError('Install the Apple silicon host tool from macOS')
        run('codesign', '--verify', tool)
        destination = SRC/'prebuilt/host'
        destination.mkdir(parents=True, exist_ok=True)
        shutil.copy(tool, destination/tool.name)
        for file in built:
            shutil.copyfile(file, destination.parent/file.name)


if __name__ == '__main__':
    cli = ArgumentParser(description=__doc__)
    cli.add_argument('work', type=Path)
    cli.add_argument('--jobs', type=int, default=4)
    cli.add_argument('--install', action='store_true')
    cli.add_argument('--ndk', type=Path, default=os.getenv('SPECS_NDK', str(Path.home()/'SpecsNDK/ndk')))
    cli.add_argument('--targets', nargs='+', choices=['host', 'Clang', 'Simulator-macOS'])
    args = cli.parse_args()
    selected = args.targets or ['host', 'Clang'] + (['Simulator-macOS'] if sys.platform == 'darwin' else [])
    build(args.work.resolve(), args.jobs, args.install, args.ndk.resolve(), selected)
