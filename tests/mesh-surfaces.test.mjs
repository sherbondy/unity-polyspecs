import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath,loadExample} from '../tools/runtime.mjs';

const path='../Validation/Fixtures/surfaces';
const {rows,queries,verified}=JSON.parse(readFileSync('Validation/Fixtures/surfaces/reference.json','utf8'));
const {v,vec,sub,len,scale,q,euler,dot}=polyMath();
const mask=1<<27;
const close=(actual,expected,tolerance=1e-4)=>assert(len(sub(actual,expected))<tolerance,JSON.stringify({actual,expected}));
test('SurfaceProbe reads a real triangle through Collider.Raycast, linecasts and nonallocating queries',()=>{
    const app=play(path);
    assert.equal(app.doc.collisionMeshes.length,2);
    app.tick(3);
    const probe=app.script('SurfaceProbe');
    assert.equal(verified,12);
    assert.equal(probe.passed,verified);
    assert.equal(probe.floor.shape.surface,0);
    assert.equal(probe.solid.shape.surface,1);
    assert.deepEqual(app.messages,[['mesh.result','12']]);
    assert.deepEqual(app.logs,[]);
});
test('792 Unity mesh casts compare misses, hit triangles, both UV sets, vertex weights, distances and normals',()=>{
    const {state:s}=play(path);
    let hits=0;
    for(const {o,d,yes,hit,reverse,label} of rows){
        s.doc.queriesHitBackfaces=reverse;
        const ray={origin:vec(o),direction:vec(d)};
        const b=s.physics.raycast(ray,5,mask);
        assert.equal(!!b,yes,JSON.stringify([label,o,d]));
        if(!yes)continue;
        hits++;
        assert.equal(b.collider.$node.name,label);
        assert.equal(b.triangleIndex,hit.tri);
        assert(Math.abs(b.distance-hit.distance)<1e-4);
        close(b.barycentricCoordinate,vec(hit.bary));
        close(b.textureCoord,vec(hit.uv));
        close(b.textureCoord2,vec(hit.uv2));
        close(b.point,vec(hit.point));
        close(b.normal,vec(hit.normal));
        assert.equal(s.physics.raycast(ray,b.distance-.0002,mask),null);
    }
    assert.equal(rows.length,792);assert.equal(hits,504);
});
test('Unity sphere, capsule and oriented box overlaps and contact presence match on 396 mesh poses',()=>{
    const app=play(path),s=app.state,P=s.physics,probe=app.script('SurfaceProbe');
    const box=s.find('Test box').shapes[0].component;
    let count=0,near=0,depths=0,worst=0;
    for(const r of queries){
        const n=s.find(r.label),b=P.shape(n,n.shapes[0]),p=vec(r.p);
        assert.equal(P.overlap(p,.1,mask).length,Number(r.sphere));
        assert.equal(P.overlapCapsule(vec(r.s1),vec(r.s2),.08,mask).length,Number(r.capsule));
        assert.equal(P.overlap(p,vec(r.half),mask,0,false,-Infinity,Infinity,vec(r.rot)).length,Number(r.obb));
        const sphere=P.placed(probe.ball,p,q()),obb=P.placed(box,p,vec(r.rot));
        for(const [query,active,d,n] of [[sphere,r.contact,r.gap,r.normal],[obb,r.touch,r.g2,r.n2]]){
            const hit=P.penetration(query,b);
            assert.equal(!!hit,active,JSON.stringify([r.label,r.p]));
            if(!active)continue;
            const reverse=P.penetration(b,query);
            close(hit.normal,scale(reverse.normal,-1));
            assert(Math.abs(len(hit.normal)-1)<1e-5);
            assert(hit.penetration>=0&&Number.isFinite(hit.penetration));
            assert(Math.abs(reverse.penetration-hit.penetration)<1e-5);
            // Contact generation can choose different valid separation axes.
            // Keep this as an error budget, separate from hit classification.
            const error=Math.abs(hit.penetration-d);
            if(query===sphere){assert(error<1e-4,error);assert(dot(hit.normal,vec(n))>.999)}
            worst=Math.max(worst,error);depths++;
            if(error<.002&&dot(hit.normal,vec(n))>.999)near++;
        }
        if(r.closest){close(P.closest(b,p),vec(r.closest),.001);count++}
    }
    assert.equal(queries.length,396);assert.equal(count,198);
    assert.equal(depths,313);assert(near>=263,[near,depths]);assert(worst<.061,worst);
});
test('One asset follows different transforms, including a moved and rotated negative scale',()=>{
    const {state:s}=play(path),P=s.physics;
    const n=s.find('Rim'),c=n.shapes[0],old=P.shape(n,c);
    assert.equal(old.surface.model,P.shape(s.find('Mirrored'),s.find('Mirrored').shapes[0]).surface.model);
    const ray={origin:v(.56,2,.63),direction:v(0,-1,0)};
    const before=P.raycast(ray,4,mask);
    assert(before);
    s.move(n,v(0,2,0));s.turn(n,euler(0,90,0));n.s=v(-1,1,1);
    assert.equal(P.shape(n,c),old,'the physics pose changes only after synchronization');
    s.call('Physics','SyncTransforms',null,[]);
    const moved=P.shape(n,c);
    assert.notEqual(old,moved);assert.equal(old.surface.model,moved.surface.model);
    const after=P.raycast({origin:v(.63,4,.56),direction:v(0,-1,0)},4,mask);
    close(after.point,v(.63,before.point.y+2,.56));
    close(after.textureCoord,before.textureCoord);
    c.enabled=false;
    assert.equal(P.castCollider(c.component,ray,10),null);
});
test('Reject invalid collision buffers before reading or traversing a model',()=>{
    for(const offset of [0,4,8,12,16,20,20+121*28+24,-6]){
        const e=loadExample(path),b=Buffer.from(e.doc.collisionMeshes[0],'base64');
        b.writeUInt32LE(0xffffffff,offset>=0?offset:b.length+offset);
        e.doc.collisionMeshes[0]=b.toString('base64');
        assert.throws(()=>play(null,new Map(),{},e).tick(),/Invalid mesh collider data/);
    }
});

test('3D hit values copy independently, use Unity setters and retain their collider identity',()=>{
    const {state:s}=play(path);
    const source=rows.find(r=>r.yes&&!r.reverse);
    const original=s.physics.raycast({origin:vec(source.o),direction:vec(source.d)},5,mask);
    assert(original);
    const slot={};
    s.write(s.ref(slot,'hit'),original);
    const call=(name,...args)=>s.call('RaycastHit',name,s.ref(slot,'hit'),args);
    const before=original.distance;
    call('set_point',v(7,6,5));call('set_normal',v(0,3,0));call('set_distance',-2.125);
    assert.equal(original.distance,before);
    assert.equal(call('get_distance'),-2.125);
    close(call('get_normal'),v(0,3,0));
    close(call('get_point'),v(7,6,5));
    call('set_barycentricCoordinate',v(2,3,4));
    close(call('get_barycentricCoordinate'),v(-4,2,3));
    assert.equal(call('get_colliderInstanceID'),s.call('Object','GetInstanceID',original.collider,[]));
    const uv=call('get_textureCoord2');
    const n=slot.hit.transform.$node;
    n.lightmapST=[.5,.25,.2,.4];
    const light=call('get_lightmapCoord');
    assert(Math.abs(light.x-uv.x*.5-.2)<1e-5&&Math.abs(light.y-uv.y*.25-.4)<1e-5);
    slot.hit=s.zero('RaycastHit');
    assert.equal(call('get_colliderInstanceID'),0);
    assert.equal(call('get_triangleIndex'),0);
    assert.throws(()=>call('get_lightmapCoord'),e=>e.$type==='System.NullReferenceException');
});
