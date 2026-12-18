import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath,loadExample} from '../tools/runtime.mjs';

import {runtimeSource,fromMediaProject} from '../tools/runtime.mjs';
import {mkdirSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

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

// Repack the Unity fixture independently of SurfaceArchive.Encode.
function archivedSurfaces(share=true){
    const pair=loadExample(path),{doc}=pair;
    doc.surfaceArchive=1;
    doc.mutableMeshes=doc.mutableMeshes||[];
    doc.collisionMeshes=doc.collisionMeshes.map(text=>{
        const b=Buffer.from(text,'base64');
        const flags=b.readUInt32LE(4),n=b.readUInt32LE(8),faces=b.readUInt32LE(12),cells=b.readUInt32LE(16);
        const end=20+(12+(flags&2?8:0)+(flags&4?8:0))*n,start=end+32*cells,stride=(b.length-start)/faces;
        const planes=Buffer.alloc(b.length-start);
        for(let k=0;k<stride;k++)
            for(let i=0;i<faces;i++)planes[k*faces+i]=b[start+i*stride+k];
        const row={};
        if(share&&!(flags&1)){
            const skip=12*n,xyz=20+12*n;
            const raw=Buffer.concat([b.subarray(20,xyz),Buffer.alloc(skip,33),b.subarray(xyz,end)]);
            row.source=doc.mutableMeshes.length;
            row.skip=skip;
            doc.mutableMeshes.push({n,flags:25,bytes:raw.toString('base64')});
        }
        row.body=Buffer.concat([b.subarray(0,row.source==null?end:20),planes]).toString('base64');
        return row;
    });
    return pair;
}
test('Archived convex and triangle colliders match all Unity casts, both shared and independent',()=>{
    for(const share of [false,true]){
        const app=play(path,new Map(),{},archivedSurfaces(share));
        app.tick(3);
        assert.equal(app.script('SurfaceProbe').passed,12);
        for(const {o,d,yes,hit,reverse,label} of rows){
            app.state.doc.queriesHitBackfaces=reverse;
            const b=app.state.physics.raycast({origin:vec(o),direction:vec(d)},5,mask);
            assert.equal(!!b,yes);
            if(!yes)continue;
            assert.equal(b.collider.$node.name,label);
            assert.equal(b.triangleIndex,hit.tri);
            assert(Math.abs(b.distance-hit.distance)<1e-4);
            close(b.barycentricCoordinate,vec(hit.bary));
            close(b.textureCoord,vec(hit.uv));close(b.textureCoord2,vec(hit.uv2));
            close(b.normal,vec(hit.normal));close(b.point,vec(hit.point));
        }
    }
});
test('Signed-page representation loads archived, shared and inline collision surfaces and mutable render geometry',async t=>{
    const root=mkdtempSync(join(tmpdir(),'ps-binary-'));
    t.after(()=>rmSync(root,{recursive:true,force:true}));
    const assets=join(root,'Project','Assets'),store=join(root,'Content');
    mkdirSync(assets,{recursive:true});mkdirSync(store);
    const loader=readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/contentPages.js','utf8');
    const program=readFileSync('Validation/Fixtures/surfaces/methods.js','utf8');
    for(const kind of ['direct','archived','shared']){
        const {doc}=kind==='direct'?loadExample(path):archivedSurfaces(kind==='shared');
        const entries=[],chunks=[];
        function field(type,key,row,property){
            const b=Buffer.from(row[property],'base64');
            chunks.push(b);entries.push([type,key,b.length]);row[property]=null;
        }
        doc.collisionMeshes.forEach((v,i)=>{
            if(typeof v==='string')field('collider',i,doc.collisionMeshes,i);
            else field('body',i,v,'body');
        });
        // Mesh data from a second asset. It also serves as the immutable
        // drawing basis for the editable mesh's position and index residuals.
        const packed=Buffer.alloc(40+14*3);
        packed.writeFloatLE(2,20);packed.writeFloatLE(2,24);
        packed.writeUInt16LE(32768,54);packed.writeUInt16LE(32768,70);
        const draw={v:packed.toString('base64'),i:Buffer.from([0,0,1,0,2,0]).toString('base64')};
        (doc.meshes??={}).grid=draw;
        field('v','grid',draw,'v');field('i','grid',draw,'i');
        (doc.mutableMeshes??=[]).push({name:'Grid',n:3,format:0,layout:[[0,0,3,0]],flags:0,parts:[[3,0]],
            center:[.5,.5,0],size:[1,1,0],bytes:'AAAAAA==',basis:'grid'});
        doc.mutableMeshes.forEach((v,i)=>field('mesh',i,v,'bytes'));
        const payload=Buffer.concat(chunks),split=payload.length-29;
        const pages=[payload.subarray(0,split),payload.subarray(split)].map(b=>{
            const key=createHash('sha256').update(b).digest('hex');
            writeFileSync(join(store,key+'.bin'),b);
            return [key,b.length];
        });
        const index={version:1,base:'https://example.org/',pages,entries};
        writeFileSync(join(assets,'PolyScene.json'),JSON.stringify(doc));
        writeFileSync(join(assets,'Bridge.js'),runtimeSource+'\n'+loader+
            "\nvar polyConfig={data:JSON.parse(requireAsset('./PolyScene.json').getString()),program:"+
            program+',content:'+JSON.stringify(index)+'};\npolyHost(polyConfig,null);');
        const app=await fromMediaProject(join(root,'Project'),{bytes:b=>{
            if(typeof b==='string')return Buffer.from(b,'base64');
            assert.equal(Object.prototype.toString.call(b),'[object Uint8Array]');
            return b;
        }});
        app.tick(3);
        assert.equal(app.script('SurfaceProbe').passed,verified,kind);
        const idx=doc.mutableMeshes.length-1;
        const mesh=app.state.meshes.load(idx);
        assert.equal(mesh.vertices[1].x,1);assert.equal(mesh.vertices[2].y,1);
        assert.deepEqual([...mesh.parts[0].indices],[0,1,2]);
        mesh.vertices[1].x=9;app.state.meshes.unload(mesh);
        assert.equal(app.state.meshes.load(idx).vertices[1].x,1);
        assert.deepEqual([...app.doc.meshes.grid.i],[0,0,1,0,2,0]);
    }
});

test('Archived colliders reject missing references, bad offsets, damaged partitions and short face data',()=>{
    for(const change of [
        r=>r.source=500000,r=>r.skip=4,r=>r.skip=-4,r=>r.body=r.body.slice(0,-4),
        r=>{const b=Buffer.from(r.body,'base64');b.writeUInt32LE(1,16);r.body=b.toString('base64')},
        r=>{const b=Buffer.from(r.body,'base64');b[20]=255;r.body=b.toString('base64')}
    ]){
        const pair=archivedSurfaces();
        change(pair.doc.collisionMeshes[0]);
        assert.throws(()=>play(path,new Map(),{},pair).tick(3),/Invalid mesh collider archive/);
    }
});

test('Scaled convex penetration uses the correct Unity version in both argument orders',()=>{
    const app=play(path),s=app.state,P=s.physics;
    const n=s.find('Scaled'),mesh=P.shape(n,n.shapes[0]);
    const r=queries[310];
    assert.equal(r.label,'Scaled');
    assert.equal(s.doc.physicsVersion,67);
    const sphere=P.placed(app.script('SurfaceProbe').ball,vec(r.p),q());
    const check=(depth,normal)=>{
        const forward=P.penetration(sphere,mesh),reverse=P.penetration(mesh,sphere);
        assert(Math.abs(depth-forward.penetration)<1e-5);
        assert(Math.abs(depth-reverse.penetration)<1e-5);
        close(forward.normal,vec(normal));
        close(reverse.normal,scale(vec(normal),-1));
    };
    check(r.gap,r.normal);
    // Same position, scale, mesh and orientation captured in 6000.2.6f2.
    delete s.doc.physicsVersion;
    check(.341435045,[-.5937391,.0615766048,.8022982]);
});
