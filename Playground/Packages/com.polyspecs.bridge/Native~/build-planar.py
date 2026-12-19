"""Build the optional Box2D module and its host-side differential tests.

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

PIN = '9ebbbcd960ad424e03e5de6e66a40764c16f51bc'
REMOTE = 'https://github.com/erincatto/box2d.git'
SRC = Path(__file__).resolve().parent


def git(root, *args):
    return subprocess.check_output(['git', '--no-replace-objects', '-C', root, *args])


def replace(text, old, new, expected=1):
    if text.count(old) != expected:
        raise ValueError('Review the pinned Box2D source at ' + old)
    return text.replace(old, new)


def patch(path, text):
    if path in ('include/box2d/b2_body.h', 'include/box2d/b2_contact.h'):
        flags = 'polyLinearLocks=0;' if path.endswith('b2_body.h') else 'polyLockA=0, polyLockB=0;'
        text = replace(text, 'public:', 'public:\n\tuint8 '+flags)
    if path == 'src/dynamics/b2_island.cpp':
        # Project joint velocity impulses before the next constraint can read
        # the body. Keep the anchor position solve and effective masses intact.
        for i, method in (('i','Init'),('j','Solve')):
            joint = 'm_joints['+i+']'
            key = joint+'->'+method+'VelocityConstraints(solverData);'
            code = '''
            for (b2Body* b : {JOINT->GetBodyA(),JOINT->GetBodyB()})
            {
                if(!b->polyLinearLocks)continue;
                b2Vec2& v=solverData.velocities[b->m_islandIndex].v;
                if(b->polyLinearLocks&1)v.x=0;
                if(b->polyLinearLocks&2)v.y=0;
            }'''
            text = replace(text, key, key+code.replace('JOINT',joint))
        text = '#include <initializer_list>\n'+text
    if path in ('src/dynamics/b2_contact_solver.cpp','src/dynamics/b2_contact_solver.h'):
        text = replace(text,'float invMassA, invMassB;', 'float invMassA, invMassB;\n\tuint8 lockA, lockB;')
    if path == 'src/dynamics/b2_contact_solver.cpp':
        # Unity force send/receive masks affect response on each side, never
        # the reported contact impulse. Apply them on warm, regular, block
        # and continuous solves. A post-solve position clamp is too late.
        import re
        for side in 'AB':
            for record in ('vc','pc'):
                key = record+'->invMass'+side+' = body'+side+'->m_invMass;'
                text = replace(text,key,key+'\n\t\t'+record+'->lock'+side+' = contact->polyLock'+side+';')
        def locked(m):
            value, side, op, delta = m.groups()
            lock = ('vc' if value in 'vw' else 'pc')+'->lock'+side
            if value in 'wa':
                return 'if(!('+lock+'&4)) '+m.group(0)
            return ' '.join('if(!('+lock+'&'+bit+')) '+value+side+'.'+axis+' '+op+' m'+side+' * '+delta+'.'+axis+';'
                            for axis,bit in (('x','1'), ('y','2')))
        text, count = re.subn(r'([vcwa])([AB]) ([-+]=) [mi]\2 \* ([^;]*);', locked, text)
        if count != 36:
            raise ValueError('Review contact response updates: '+str(count))
    if path == 'include/box2d/b2_time_step.h':
        key = 'struct B2_API b2TimeStep\n{'
        return replace(text, key, '''// PolySpecs per-world values. Propagate them through both solver passes.
struct b2PolySettings
{
    float translation=100, rotation=6.2831853f;
    float linearSleep=.01f, angularSleep=.034906585f, sleepTime=.5f;
    float correction=.2f, toiCorrection=.75f, maxLinear=.2f, maxAngular=.13962634f;
    bool reuseContacts=false;
};
''' + key + '\n\tb2PolySettings settings;')
    if path == 'include/box2d/b2_world.h':
        return replace(text, 'public:', 'public:\n\tb2PolySettings settings;\n\tvoid PolyRefresh(){ m_newContacts = true; }')
    if path == 'include/box2d/b2_broad_phase.h':
        key='class B2_API b2BroadPhase'
        text = replace(text, key, 'void b2PolyPairs(b2Pair*,int,const b2DynamicTree&);\n\n'+key)
        # A dense spawn can have O(fixtures^2) AABB candidates, even if
        # filters or static bodies ultimately reject every pair. Drain the
        # queue between complete queries. A single query cannot return
        # more than the live fixture count, capped at 16,384 by the reader.
        query = 'm_tree.Query(this, fatAABB);'
        first = '// Send pairs to caller'
        last = '// Clear move flags'
        pre, pairs = text.split(first)
        pairs, tail = pairs.split(last)
        send = '''auto flush = [&]()
    {
        b2PolyPairs(m_pairBuffer,m_pairCount,m_tree);
    '''+pairs+'''
        m_pairCount = 0;
    };
    // Reset pair buffer'''
        pre = replace(pre, '// Reset pair buffer', send)
        pre = replace(pre, query, query+'\n\t\tif (m_pairCount >= 16384) flush();')
        text = pre + 'if (m_pairCount) flush();\n\t' + last + tail
    if path == 'include/box2d/b2_contact_manager.h':
        text = replace(text, 'int32 m_contactCount;', 'int32 m_contactCount;\n\tbool polyOverflow = false;')
    if path == 'src/dynamics/b2_contact_manager.cpp':
        # A live pair being refiltered at capacity is still valid. Only
        # enforce the bound for a new contact after both filters pass.
        key = '// Contact creation may swap fixtures.'
        text = replace(text, key, 'if(m_contactCount >= 65536){polyOverflow=true;b2Contact::Destroy(c,m_allocator);return;}\n\t'+key)
    if path == 'src/collision/b2_dynamic_tree.cpp':
        # Keep prospective contact registration aligned with the script
        # solver when a moving wheel changes direction over a joined edge.
        text = replace(text, 'b2_aabbMultiplier * displacement', '2.0f * displacement')
    if path == 'src/dynamics/b2_world.cpp':
        marker = 'void b2World::SolveTOI('
        text = replace(text, marker, 'bool b2PolyFirst(b2Contact*,b2Contact*);\n'+marker)
        text = replace(text, 'if (alpha < minAlpha)', 'if (alpha < minAlpha || (alpha==minAlpha && alpha<1 && b2PolyFirst(c,minContact)))')
        text = replace(text, 'b2TimeStep step;', 'b2TimeStep step;\n\tstep.settings=settings;')
        text = replace(text, 'b2TimeStep subStep;', 'b2TimeStep subStep;\n\t\tsubStep.settings=step.settings;')
        text = replace(text, 'm_contactManager.Collide();', 'if(!settings.reuseContacts)m_contactManager.Collide();')
        for d in 'AB':
            text = replace(text, 'b'+d+'->IsBullet() || type'+d+' != b2_dynamicBody', 'b'+d+'->IsBullet()')
    if path == 'src/dynamics/b2_island.cpp':
        key = 'void b2Island::Solve('
        text = replace(text, key, 'void b2PolyCells(b2Contact**,int);\n'+key)
        first='contactSolverDef.contacts = m_contacts;'
        text = text.replace(first, 'b2PolyCells(m_contacts,m_contactCount);\n\t'+first,1)
        impact = 'b2Assert(toiIndexA < m_bodyCount);'
        text = replace(text, impact, '''// Keep the contact that selected the impact in slot zero.
    // Other cells in the same pair follow ordinary constraint order.
    if (m_contactCount > 2) b2PolyCells(m_contacts + 1, m_contactCount - 1);
    b2Assert(toiIndexA < m_bodyCount);''')
        marker = 'void b2Island::SolveTOI('
        a, b = text.split(marker)
        def limits(part, name):
            for native, field in [('Translation', 'translation'), ('Rotation', 'rotation')]:
                value = name + '.settings.' + field
                part = replace(part, 'b2_max'+native+'Squared', '('+value+'*'+value+')')
                part = replace(part, 'b2_max'+native, value)
            return part
        text = limits(a, 'step') + marker + limits(b, 'subStep')
        text = replace(text, 'b2_linearSleepTolerance', 'step.settings.linearSleep', 2)
        text = replace(text, 'b2_angularSleepTolerance', 'step.settings.angularSleep', 2)
        text = replace(text, 'b2_timeToSleep', 'step.settings.sleepTime')
    if path == 'src/dynamics/b2_body.cpp':
        key='// Touch the proxies'
        text = replace(text, key, 'm_world->m_newContacts = true;\n\t'+key)
    if path == 'include/box2d/b2_polygon_shape.h':
        text = replace(text, 'b2Vec2 m_centroid;', 'const class b2Body* polyBoxBody = nullptr;\n\tb2Vec2 m_centroid;')
    if path == 'src/collision/b2_collide_polygon.cpp':
        key='void b2CollidePolygons('
        text = replace(text, key, '''#include "box2d/b2_body.h"
// In Unity 2D an unrotated static face is tested in dynamic-body
// coordinates before the contact is clipped in world coordinates.
// Both comparisons are observable at the skin boundary.
static bool polyFace(float base,float lo,float hi,float moving,float a,float b,float r)
{
    const float left=base+lo,right=base+hi;
    return ((moving-right)+a)<=r && ((moving+a)-right)<=r &&
           ((left-moving)-b)<=r && (left-(moving+b))<=r;
}
static int polyFaces(const b2PolygonShape* a,const b2Transform& x,
                     const b2PolygonShape* b,const b2Transform& y,float r)
{
    if(!a->polyBoxBody||!b->polyBoxBody||x.q.c!=1||y.q.c!=1||x.q.s||y.q.s)return -1;
    const auto t=a->polyBoxBody->GetType(),u=b->polyBoxBody->GetType();
    if(t==b2_dynamicBody&&u==b2_staticBody)return polyFaces(b,y,a,x,r);
    if(t!=b2_staticBody||u!=b2_dynamicBody)return -1;
    const auto l=a->m_vertices[0],h=a->m_vertices[2],p=b->m_vertices[0],q=b->m_vertices[2];
    return polyFace(x.p.x,l.x,h.x,y.p.x,p.x,q.x,r)&&polyFace(x.p.y,l.y,h.y,y.p.y,p.y,q.y,r);
}
''' + key)
        text = replace(text, 'if (separationA > totalRadius)', '''const int face=b2Abs(separationA-totalRadius)<.00001f?
        polyFaces(polyA,xfA,polyB,xfB,totalRadius):-1;
    if (face==0 || (face<0 && separationA > totalRadius))''')
        text = replace(text, 'if (separationB > totalRadius)', 'if (face<0 && separationB > totalRadius)')
        text = replace(text, 'if (separation <= totalRadius)', 'if (face==1 || separation <= totalRadius)')
    if path == 'include/box2d/b2_circle_shape.h':
        text = replace(text, 'b2Vec2 m_p;', '''b2Vec2 m_p;
    bool polyCapsule=false;
    b2Vec2 polyAxis[2]={{0,0},{0,0}};''')
    if path == 'src/collision/b2_distance.cpp':
        text=replace(text,'m_vertices = &circle->m_p;\n\t\t\tm_count = 1;',
            'm_vertices = circle->polyCapsule ? circle->polyAxis : &circle->m_p;\n\t\t\tm_count = circle->polyCapsule?2:1;')
    if path == 'src/collision/b2_circle_shape.cpp':
        key='b2Vec2 p = transform.p + b2Mul(transform.q, m_p);'
        text=replace(text,key,'''if(polyCapsule){
        const auto a=b2Mul(transform,polyAxis[0]),b=b2Mul(transform,polyAxis[1]);
        const b2Vec2 r(m_radius,m_radius);
        aabb->lowerBound=b2Min(a,b)-r;
        aabb->upperBound=b2Max(a,b)+r;
        return;
    }
    '''+key)
        key='massData->center = m_p;'
        text=replace(text,key,'''if(polyCapsule){
        const float r=m_radius,h=(polyAxis[1]-polyAxis[0]).Length();
        const float box=2*r*h,disk=b2_pi*r*r;
        massData->center=m_p;
        massData->mass=density*(box+disk);
        const float i=box*(h*h+4*r*r)/12+disk*(r*r*.5f+h*h*.25f)-.5f*h*r*r*r;
        massData->I=density*i+massData->mass*b2Dot(m_p,m_p);
        return;
    }
    '''+key)
        key='b2Vec2 center = transform.p + b2Mul(transform.q, m_p);'
        text=replace(text,key,'''if(polyCapsule){
        const auto local=b2MulT(transform,p)-polyAxis[0],axis=polyAxis[1]-polyAxis[0];
        const float t=b2Clamp(b2Dot(local,axis)/axis.LengthSquared(),0.0f,1.0f);
        return (local-t*axis).LengthSquared()<=m_radius*m_radius;
    }
    '''+key)
    if path in ('src/collision/b2_collide_circle.cpp','src/collision/b2_collide_edge.cpp'):
        marker='void b2CollideCircles(' if path.endswith('_circle.cpp') else 'void b2CollideEdgeAndCircle('
        text=replace(text,marker,'''void b2PolyCapsule(b2Manifold*,const b2Shape*,const b2Transform&,const b2CircleShape*,const b2Transform&);
''' + marker)
        for label, key, first in [('Circles','circleA','circleA->polyCapsule||'),('PolygonAndCircle','polygonA',''),('EdgeAndCircle','edgeA','')]:
            marker='void b2Collide'+label+'('
            if marker not in text: continue
            at=text.index('manifold->pointCount = 0;',text.index(marker))
            text=text[:at]+'if('+first+'circleB->polyCapsule)return b2PolyCapsule(manifold,'+key+',xfA,circleB,xfB);\n\t'+text[at:]
    if path == 'include/box2d/b2_edge_shape.h':
        text = replace(text, 'bool m_oneSided;', 'bool m_oneSided;\n\tbool polyBefore=false,polyAfter=false;')
    if path == 'src/collision/b2_collide_edge.cpp':
        key='if (edgeA->m_oneSided)'
        if text.count(key)!=2: raise ValueError('Review edge adjacency')
        text = text.replace(key, 'if (edgeA->m_oneSided || edgeA->polyBefore)',1)
        text = replace(text, key, 'if (edgeA->m_oneSided || edgeA->polyAfter)')
        text = replace(text,'if (oneSided)\n\t{\n\t\t// Smooth collision', '''if (oneSided || (primaryAxis.type==b2EPAxis::e_edgeB &&
        (b2Dot(primaryAxis.normal,edge1)<=0?edgeA->polyBefore:edgeA->polyAfter)))
    {
        // Smooth collision''')
        for side in '12':
            key='bool convex'+side+' = b2Cross'
            text=replace(text,key,'bool convex'+side+' = (b2Dot(primaryAxis.normal,normal1)<0?-1:1)*b2Cross')
    if path == 'include/box2d/b2_wheel_joint.h':
        text=replace(text,'protected:', 'float polyOmega=0,polyRatio=0;\nprotected:')
    if path == 'src/dynamics/b2_wheel_joint.cpp':
        mark='if (m_stiffness > 0.0f && invMass > 0.0f)'
        text=replace(text,mark,'m_stiffness=polyOmega*polyOmega*m_axialMass;\n\tm_damping=2*polyRatio*polyOmega*m_axialMass;\n\t'+mark)
    if path == 'include/box2d/b2_revolute_joint.h':
        text=replace(text,'protected:', 'bool polyAngularOnly=false;\nprotected:')
    if path == 'src/dynamics/b2_revolute_joint.cpp':
        text=replace(text,'b2_maxAngularCorrection','data.step.settings.maxAngular',4)
        for marker in ('// Solve point-to-point constraint\n\t{','// Solve point-to-point constraint.\n\t{'):
            text=replace(text,marker,'if(!polyAngularOnly)\n\t{')
    if path == 'src/dynamics/b2_prismatic_joint.cpp':
        text=replace(text,'float impulse = -m_axialMass * (Cdot + b2Max(C, 0.0f) * data.step.inv_dt);',
                          'float impulse = C>0 ? 0 : -m_axialMass*Cdot;',2)
        text=replace(text,'C2 = b2Min(translation - m_lowerTranslation,','C2 = b2Min(translation - m_lowerTranslation + b2_linearSlop,')
        text=replace(text,'C2 = b2Max(translation - m_upperTranslation,','C2 = b2Max(translation - m_upperTranslation - b2_linearSlop,')
    if path == 'src/dynamics/b2_contact_solver.cpp':
        text = replace(text, 'b2_baumgarte', 'm_step.settings.correction')
        text = replace(text, 'b2_toiBaumgarte', 'm_step.settings.toiCorrection')
        text = replace(text, 'b2_maxLinearCorrection', 'm_step.settings.maxLinear', 2)
    return text


def prepare(origin, target):
    if not origin.exists():
        origin.mkdir(parents=True)
        git(origin, 'init', '-q')
        git(origin, 'remote', 'add', 'origin', REMOTE)
        git(origin, 'fetch', '--depth=1', 'origin', PIN)
    if git(origin, 'remote', 'get-url', 'origin').decode().strip() != REMOTE:
        raise ValueError('Use a clean Box2D cache.')
    if git(origin, 'rev-parse', PIN + '^{commit}').decode().strip() != PIN:
        raise ValueError('Unexpected Box2D revision.')
    paths = git(origin, 'ls-tree', '-r', '--name-only', PIN, 'include', 'src', 'LICENSE').decode().splitlines()
    sources = {Path(p) for p in paths if p == 'LICENSE' or Path(p).suffix in ('.cpp', '.h')}
    if target.exists():
        for file in target.rglob('*'):
            if file.is_symlink() or (not file.is_dir() and file.relative_to(target) not in sources):
                raise ValueError('Unexpected file in generated Box2D directory: ' + str(file))
    # Use Git's object reader for reproducibility, without extracting arbitrary archives.
    with subprocess.Popen(['git','--no-replace-objects','-C',origin,'cat-file','--batch'],stdin=subprocess.PIPE,stdout=subprocess.PIPE) as p:
        for path in paths:
            if path!='LICENSE' and Path(path).suffix not in ['.cpp','.h']:
                continue
            p.stdin.write((PIN+':'+path+'\n').encode())
            p.stdin.flush()
            _, kind, length = p.stdout.readline().split()
            if Path(path).is_absolute() or '..' in Path(path).parts:
                raise ValueError(path)
            data = p.stdout.read(int(length))
            if kind!=b'blob' or p.stdout.read(1)!=b'\n':
                raise ValueError(path)
            if path=='LICENSE' and data!=(SRC.parent/'Tools~/planar-LICENSE.txt').read_bytes():
                raise ValueError('Update the Box2D notice.')
            out = target / path
            data = patch(path, data.decode('utf8')).encode('utf8')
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
    files = []
    for target in targets:
        out = work/target
        configure = ['cmake', '-S', SRC/'planar', '-B', out, '-DBOX='+str(box), '-DCMAKE_BUILD_TYPE=Release']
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
        file = out/('libpolyspecsplanar.so' if target == 'Clang' else 'libpolyspecsplanar.dylib')
        payload = file.read_bytes()
        prefixes = (bytes(Path.home().parent) + b'/', bytes(Path('/')/'Users') + b'/',
                    b'/home/', bytes(SRC), bytes(root), bytes(work))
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
