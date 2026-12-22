"""Build the Physics Core 2D module (Box2D 3 and Clipper2) and its host-side differential tests.

Only files from the pinned Git tree are used. Changes to a local checkout
never enter the build. Keep the upstream notice with binaries.
"""
from pathlib import Path
import argparse
import hashlib
import os
import shutil
import subprocess
import sys

PIN = '178495ba35695aefe9c321e569d2277f06db3b90'
REMOTE = 'https://github.com/erincatto/box2d.git'
SRC = Path(__file__).resolve().parent


def git(root, *args):
    return subprocess.check_output(['git', '--no-replace-objects', '-C', root, *args])


def contact_rules(path, data):
    """Apply the same Unity pair rule to discrete, sensor and swept contacts.
    Both and Either describe shapes. Query casts retain the native query filter.
    """
    if path == 'src/shape.h':
        return data + b'\n' + (SRC/'core2d'/'pairs.h').read_bytes()
    if path == 'src/shape.c':
        return data + b'\n' + (SRC/'core2d'/'pairs.inl').read_bytes()
    owners = {'src/broad_phase.c': b'world', 'src/sensor.c': b'queryContext->world', 'src/solver.c': b'world'}
    def edit(src, old, new, count):
        if src.count(old) != count:
            raise ValueError('Review contact filter integration for ' + path)
        return src.replace(old, new)

    # Unity also uses the full atan2 in joint errors and diagnostic angles.
    # The Box2D polynomial is visible when an angular spring applies gain.
    if path == 'src/math_functions.c':
        start = data.index(b'float b2Atan2( float y, float x )\n{')
        end = data.index(b'\n}', start) + 2
        return data[:start] + b'''float b2Atan2( float y, float x )
{
    return x == 0.0f && y == 0.0f ? 0.0f : atan2f( y, x );
}''' + data[end:]
    # Unity's unpinned revolute motor acts on A about its own axis, with
    # a stationary reference and no point constraint. Keep the live B id
    # for lifetime, connected-body filtering and diagnostic getters.
    if path == 'src/joint.h':
        return edit(data, b'bool enableLimit;\n} b2RevoluteJoint;',
                    b'bool enableLimit;\n\tbool unpinned;\n} b2RevoluteJoint;', 1)
    if path == 'src/revolute_joint.c':
        data = edit(data, b'\tfloat k = iA + iB;\n\tjoint->axialMass', b'''    if ( joint->unpinned )
    {
        joint->indexB = B2_NULL_INDEX;
        joint->frameB.q = (b2Rot){ 1, 0 };
        joint->linearImpulse = b2Vec2_zero;
        iB = base->invIB = 0;
        base->invMassB = 0;
    }
    float k = iA + iB;
    joint->axialMass''', 1)
        return edit(data, b'// Solve point-to-point constraint\n\t{', b'''// Solve point-to-point constraint
    if ( joint->unpinned )
    {
        wA -= iA * axialImpulse;
    }
    else
    {''', 1)
    # A registered pre-contact listener can change the contact on any step.
    # Read the current shape flags so existing pairs see opt-in and opt-out.
    # Unobserved pairs can still take Box2D's cached-manifold fast path.
    watch = b'( shapeA->enablePreSolveEvents || shapeB->enablePreSolveEvents )'
    if path == 'src/physics_world.c':
        return edit(data, b'if ( recycleDistance > 0.0f &&',
                    b'if ( !( world->preSolveFcn && ' + watch + b' ) && recycleDistance > 0.0f &&', 1)
    if path == 'src/contact.c':
        return edit(data, b'( contactSim->simFlags & b2_simEnablePreSolveEvents ) != 0', watch, 1)
    if path not in owners:
        return data

    data = edit(data, b'b2ShouldShapesCollide( ', b'psPairAllowed( ' + owners[path] + b'->userData, ', 1)
    # One-way masks and explicit positive groups may include candidates
    # with no matching category bits. Apply the rule after spatial pruning.
    if path == 'src/solver.c':
        # Body safetyFactor already determined whether this sweep must
        # run. Unity respects that threshold for chain segments too.
        # Keep back-face rejection, then let TOI inspect the full proxy.
        # A second .25 * minExtent cutoff misses slower box corners.
        data = edit(data, b'''\t\t\tb2Vec2 c2 = continuousContext->centroid2;
\t\t\tfloat separation2 = b2Cross( b2Sub( c2, p1 ), e );

\t\t\tfloat coreDistance = B2_CORE_FRACTION * fastBodySim->minExtent;

\t\t\tif ( separation1 < 0.0f || ( separation1 - separation2 < coreDistance && separation2 > coreDistance ) )''',
                    b'''\t\t\tif ( separation1 < 0.0f )''', 1)
    if path in ('src/sensor.c', 'src/solver.c'):
        data = edit(data, b'b2DynamicTree_OverlapAABB( ', b'b2DynamicTree_OverlapAABBAll( ', 3)
        bits = b'sensorShape->filter.maskBits' if path == 'src/sensor.c' else b'B2_DEFAULT_MASK_BITS'
        data = edit(data, b', ' + bits + b', ', b', ', 3)
    return data


def prepare(origin, target, clipper=False):
    url = 'https://github.com/AngusJohnson/Clipper2.git' if clipper else REMOTE
    pin = '21ebba05db8894f0c7217ad35ea518080f324946' if clipper else PIN
    dirs = ['CPP/Clipper2Lib/include', 'CPP/Clipper2Lib/src'] if clipper else ['include', 'src']
    license_file = 'core2d-clipper-LICENSE.txt' if clipper else 'core2d-LICENSE.txt'
    if not origin.exists():
        origin.mkdir(parents=True)
        git(origin, 'init', '-q')
        git(origin, 'remote', 'add', 'origin', url)
        git(origin, 'fetch', '--depth=1', 'origin', pin)
    if git(origin, 'remote', 'get-url', 'origin').decode().strip() != url:
        raise ValueError('Use a clean solver dependency cache.')
    if git(origin, 'rev-parse', pin + '^{commit}').decode().strip() != pin:
        raise ValueError('Unexpected solver dependency revision.')
    paths = git(origin, 'ls-tree', '-r', '--name-only', pin, *dirs, 'LICENSE').decode().splitlines()
    sources = {Path(p) for p in paths if p == 'LICENSE' or Path(p).suffix in ('.c', '.h', '.inl', '.cpp')}
    if target.exists():
        for file in target.rglob('*'):
            if file.is_symlink() or (not file.is_dir() and file.relative_to(target) not in sources):
                raise ValueError('Unexpected file in generated source directory: ' + str(file))
    # Use Git's object reader for reproducibility, without extracting arbitrary archives.
    with subprocess.Popen(['git','--no-replace-objects','-C',origin,'cat-file','--batch'],stdin=subprocess.PIPE,stdout=subprocess.PIPE) as p:
        for path in paths:
            if path!='LICENSE' and Path(path).suffix not in ['.c','.h','.inl','.cpp']:
                continue
            p.stdin.write((pin+':'+path+'\n').encode())
            p.stdin.flush()
            _, kind, length = p.stdout.readline().split()
            if Path(path).is_absolute() or '..' in Path(path).parts:
                raise ValueError(path)
            data = p.stdout.read(int(length))
            if kind!=b'blob' or p.stdout.read(1)!=b'\n':
                raise ValueError(path)
            if path=='LICENSE' and data!=(SRC.parent/'Tools~'/license_file).read_bytes():
                raise ValueError('Update the solver dependency notice.')
            data = contact_rules(path, data)
            out = target / path
            out.parent.mkdir(exist_ok=True, parents=True)
            if not out.exists() or out.read_bytes()!=data:
                out.write_bytes(data)
        p.stdin.close()
        if p.wait():
            raise ValueError('Git object read failed.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('work', type=Path)
    parser.add_argument('--source', type=Path)
    parser.add_argument('--clipper-source', type=Path)
    parser.add_argument('--ndk', type=Path, default=os.getenv('SPECS_NDK', str(Path.home()/'SpecsNDK/ndk')))
    parser.add_argument('--targets', nargs='+', choices=['host', 'Clang', 'Simulator-macOS'])
    parser.add_argument('--node-include', type=Path, help='Optional node_api.h directory for offline replay')
    parser.add_argument('--jobs', type=int, default=3)
    parser.add_argument('--install', action='store_true')
    args = parser.parse_args()
    work = args.work.resolve()
    root = args.source.resolve() if args.source else work/'Box2D'
    if SRC.parent in (work, root) or SRC.parent in work.parents or SRC.parent in root.parents:
        raise ValueError('Build outside the Unity package.')
    targets = args.targets or ['host', 'Clang'] + (['Simulator-macOS'] if sys.platform == 'darwin' else [])
    if args.install and set(targets) != {'host', 'Clang', 'Simulator-macOS'}:
        raise ValueError('Run both target builds and host tests before installing.')
    if args.jobs < 1:
        raise ValueError('Specify at least one build job.')
    box = work/'vendor'
    if box.is_symlink() or box.resolve() == root:
        raise ValueError('Use separate cache and output folders.')
    prepare(root, box)
    clip_source = args.clipper_source.resolve() if args.clipper_source else work/'Clipper2'
    clip = work/'polygons'
    if clip.is_symlink() or clip.resolve() == clip_source:
        raise ValueError('Use a separate Clipper2 input cache.')
    prepare(clip_source, clip, clipper=True)
    library = clip/'CPP'/'Clipper2Lib'
    files = []
    for target in targets:
        out = work/target
        configure = ['cmake', '-S', SRC/'core2d', '-B', out, '-DBOX='+str(box), '-DCLIPPER='+str(library), '-DCMAKE_BUILD_TYPE=Release']
        if target != 'host':
            toolchain = args.ndk.resolve()/('SpecsNDK-Toolchain-'+target+'.cmake')
            configure.append('-DCMAKE_TOOLCHAIN_FILE='+str(toolchain))
        elif args.node_include:
            if not (args.node_include/'node_api.h').is_file():
                raise ValueError('Missing node_api.h')
            configure.append('-DNODE_HEADERS='+str(args.node_include.resolve()))
        subprocess.run(configure, check=True)
        subprocess.run(['cmake', '--build', out, '--parallel', str(args.jobs)], check=True)
        if target == 'host':
            subprocess.run(['ctest', '--test-dir', out, '--no-tests=error', '--output-on-failure'], check=True)
            continue
        file = out/('libpolyspecscore2d.so' if target == 'Clang' else 'libpolyspecscore2d.dylib')
        payload = file.read_bytes()
        prefixes = (bytes(Path.home().parent) + b'/', bytes(Path('/')/'Users') + b'/',
                    b'/home/', bytes(SRC), bytes(root), bytes(clip_source), bytes(work))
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
