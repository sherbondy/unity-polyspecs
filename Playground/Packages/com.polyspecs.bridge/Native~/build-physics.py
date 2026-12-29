"""Build the optional 3D native module from the pinned, CPU-only PhysX SDK.

Run from a writable work directory, outside the package. Prerequisites are
Git, curl, Python 3, CMake and the SPECS NDK. CPU tests can also run without the NDK.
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


SSE_REV = '92f6de174717aef09033ad21568d5bb9e5470404'
SSE_SHA = '78632498a57bf7e080e84cb8d74c47ce93b204cece77eab79de2908eb8bc92ed'
SSE_LICENSE = 'e962fe0dfa637c465df35d496fb198982eb52b8afd3046f370083c6e9856b34f'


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


def prepare_neon(root, work):
    """Generate CPU sources in the build cache. Leave the checkout intact."""
    if hashlib.sha256((SRC.parent/'Tools~/sse2neon-LICENSE.txt').read_bytes()).hexdigest() != SSE_LICENSE:
        raise ValueError('Check the sse2neon redistribution notice.')
    work.mkdir(parents=True, exist_ok=True)
    header = work/'sse2neon.h'
    if not header.exists():
        url = 'https://raw.githubusercontent.com/DLTcollab/sse2neon/'+SSE_REV+'/sse2neon.h'
        data = subprocess.check_output(['curl', '--fail', '--silent', '--show-error', '--location',
                                        '--proto', '=https', '--retry', '2', url])
        if hashlib.sha256(data).hexdigest() != SSE_SHA:
            raise ValueError('Unexpected sse2neon header.')
        header.write_bytes(data)
    if hashlib.sha256(header.read_bytes()).hexdigest() != SSE_SHA:
        raise ValueError('Unexpected cached sse2neon header.')

    # The BVH34 queries use a small number of SSE operations directly. Enable
    # those translation units on NEON without changing platform selection for
    # the solver, allocator or SDK as a whole.
    destination = work/'cpu-sdk'
    if destination == root or destination.is_symlink() or destination in root.parents:
        raise ValueError('Use a separate SDK checkout and build cache.')
    def store(path, data):
        if path.is_symlink():
            raise ValueError('Unexpected link in SDK cache.')
        if not path.exists() or path.read_bytes() != data:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
    mesh = Path('physx/source/geomutils/src/mesh')
    store(destination/mesh/'sse2neon.h', header.read_bytes())
    units = 0
    for folder in ('physx/include', 'physx/source', 'pxshared/include'):
        for file in sorted((root/folder).rglob('*')):
            if not file.is_file():
                continue
            path = file.relative_to(root)
            data = file.read_bytes()
            if path.as_posix() == 'physx/source/foundation/include/PsVecMath.h':
                # The SPECS NDK reports AArch64 Linux. Opt in to the same
                # NEON vector types used by Apple's CPU and Android ARM.
                key = b'#elif PX_ANDROID && PX_NEON'
                if data.count(key) != 1:
                    raise ValueError('Unexpected vector selector.')
                data = data.replace(key, b'#elif (PX_ANDROID || (PX_LINUX && PX_A64)) && PX_NEON')
            if path.as_posix() == NEON:
                # Clang validates an unreachable SIMD lane. Use the upstream
                # constant-index path for both Clang and UWP.
                key = b'V4SplatElement(Vec4V a)\n{\n#if PX_UWP'
                if hashlib.sha256(data).hexdigest() != PATCHED:
                    data = data.replace(key, key + b' || PX_CLANG')
                if hashlib.sha256(data).hexdigest() != PATCHED:
                    raise ValueError('Unexpected SIMD header revision.')
            if path.parent == mesh and ('BV4' in file.name or file.name == 'GuMidphaseInterface.h'):
                if b'#if PX_INTEL_FAMILY' in data:
                    data = data.replace(b'#if PX_INTEL_FAMILY', b'#if (PX_INTEL_FAMILY || PX_ARM_FAMILY)')
                    if file.suffix == '.cpp':
                        data = b'#if defined(__aarch64__) || defined(_M_ARM64)\n#include "sse2neon.h"\n#endif\n'+data
                        units += 1
            if path.as_posix() == 'physx/source/simulationcontroller/src/ScNPhaseCore.cpp':
                # Unity reports trigger pairs when both shapes are triggers
                # and at least one belongs to a moving or kinematic actor.
                # The upstream filter kills these before our layer and
                # pair rules run. Route them through the same no-contact
                # trigger path as a single trigger (one event per pair).
                if hashlib.sha256(data).hexdigest() != 'c7c1a6663d40571d9b57e7bd94ecb8a209e661c9abd1c9c9ba845f6da00adfb3':
                    raise ValueError('Unexpected trigger filter revision.')
                marker = b'isTriggerPair = (trigger0 | trigger1)!=0;\n'
                if data.count(marker) != 1:
                    raise ValueError('Unexpected trigger filter.')
                start = data.index(marker) + len(marker)
                end = data.index(b'\t{\n\t\tconst bool kine0', start)
                data = data[:start] + b'\tif(!isTriggerPair)\n' + data[end:]
            if path.as_posix() == 'physx/source/physxcharacterkinematic/src/CctCharacterController.cpp':
                # The slope retry skips the artificial upward step. Applying
                # the step twice on descent lengthens the retry and reports
                # a spurious contact when a nearby lower surface is in reach.
                if hashlib.sha256(data).hexdigest() != '12a50ead365a66c3dc8abf54ef89f6418c3a334e99df5f664fae7a40ce9a8526':
                    raise ValueError('Unexpected controller pass revision.')
                descent = b'DownVector -= upDirection*stepOffset;'
                if data.count(descent) != 1:
                    raise ValueError('Unexpected controller descent.')
                data = data.replace(descent, b'if(!(mFlags & STF_WALK_EXPERIMENT)) ' + descent)
            if path.as_posix() == 'physx/source/lowleveldynamics/src/DyFeatherstoneForwardDynamic.cpp':
                # Keep the orientation branch produced by integration. Flipping
                # the relative quaternion at pi changes the generalized angles
                # discontinuously and can reverse an active spherical drive.
                flip = b'if(newParentToChild.w < 0.f)\n\t\t\tnewParentToChild = -newParentToChild;'
                if data.count(flip) != 1:
                    raise ValueError('Unexpected spherical joint integrator.')
                data = data.replace(flip, b'')
            if path.as_posix() == 'physx/source/lowleveldynamics/src/DyFeatherstoneArticulation.cpp':
                # Expose the actual per-drive solver impulse. Reconstructing it
                # from acceleration would include contact and friction forces.
                sample = Path(__file__).with_name('drive-sample.inl').read_bytes()
                marker = b'void FeatherstoneArticulation::copyInternalStateToCache('
                if data.count(marker) != 1:
                    raise ValueError('Unexpected articulation cache reader.')
                index = data.index(b'{', data.index(marker)) + 1
                data = data[:index] + b'\n' + sample + b'\n' + data[index:]
            store(destination/path, data)
    if units != 9:
        raise ValueError('Unexpected BVH34 source set.')
    return destination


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
    root = prepare_neon(root, work)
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
        for variant, directory in [('physx', out), ('vehicles', out/'vehicles')]:
            file = directory/('libpolyspecs.so' if target == 'Clang' else 'libpolyspecs.dylib')
            payload = file.read_bytes()
            prefixes = (bytes(Path.home().parent) + b'/', bytes(SRC), bytes(root), bytes(work))
            if any(p in payload for p in prefixes if len(p) > 2):
                raise ValueError('Local build paths remain in '+file.name)
            print(variant, file.name, len(payload), hashlib.sha256(payload).hexdigest())
            files.append((variant, file))
    if args.install:
        for variant, file in files:
            dest = SRC/'prebuilt'/variant
            dest.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(file, dest/file.name)


if __name__ == '__main__':
    main()
