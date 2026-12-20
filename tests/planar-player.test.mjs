import {verifySceneOrder} from '../tools/scene-order.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {verifyPlanarReplays} from '../tools/planar-replays.mjs';
import {planarFloat} from '../tools/planar-float.mjs';
// These tests choose each backend explicitly and assert the step count.
import {sceneFactory as polyScene} from '../tools/runtime.mjs';
import {driverPath,nativePlanar} from '../tools/planar-host.mjs';

const B=runInNewContext(readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/boxCore.js','utf8')+';polyBox2D');
function contacts(rotation,x=0,y=0.995){
    const block=new B.b2PolygonShape().SetAsBox(.5,.5);
    const floor=new B.b2PolygonShape().SetAsBox(4,.5);
    const up=new B.b2Transform().SetPositionAngle({x,y},rotation);
    const down=new B.b2Transform().SetIdentity();
    function pair(a,b,c,d){
        const m=new B.b2Manifold();
        B.b2CollidePolygons(m,a,b,c,d);
        return {
            type:m.type,
            ids:Array.from(m.points.slice(0,m.pointCount),({id:{cf}})=>
                [cf.indexA,cf.indexB,cf.typeA,cf.typeB])
        };
    }
    return [pair(block,up,floor,down),pair(floor,down,block,up)];
}

test('flipped polygon contacts keep both surface IDs even when a vertex clips the edge',()=>{
    for (const angle of [-.015,.015]) for (const x of [0,3.65,-3.65]){
        const [a,b]=contacts(angle,x);
        assert.equal(a.ids.length,2);
        assert.notEqual(a.type,b.type);
        assert.notDeepEqual(a.ids[0],a.ids[1]);
        for(const [,,u,v] of a.ids)assert.notEqual(u,v);
        assert.deepEqual(a.ids,b.ids.map(([i,j,u,v])=>[j,i,v,u]));
    }
    const [a,b]=contacts(.1);
    assert.equal(a.ids.length,1);
    assert.deepEqual(a.ids,b.ids.map(([i,j,u,v])=>[j,i,v,u]));
});

test('float lowering preserves evaluation order, grouping and integer IDs beyond 24 bits',()=>{
    const source=`
        const contact={impulse:1.75,id:16777217}, calls=[];
        function step(x){calls.push(x);return x}
        const a=step(2**24) + step(1) - step(2**24);
        const b=(step(2**24) - step(2**24)) + step(1);
        const c=.02 * 10, d=1 / (3 - 1) * Math.sqrt(2);
        contact.impulse += .05;
        contact.id += 1;
        const order=contact.id-1;
        [calls.join(','),a,b,c,d,contact.impulse,contact.id,order,'box'+b];`;
    const f=Math.fround;
    for(const file of ['b2_math.js','dist/dynamics/b2_contact_solver.js','build\\b2_motor_joint.js']){
        const result=runInNewContext(planarFloat(source,file));
        assert.deepEqual([...result],['16777216,1,16777216,16777216,16777216,1',0,1,
            f(f(.02)*10),f(.5*f(Math.sqrt(2))),f(1.75+f(.05)),16777218,16777217,'box1']);
    }
    assert.equal(planarFloat(source,'game.js'),source);
    assert.throws(()=>planarFloat('this.data[i++] *= coefficient;','b2_math.js'),/Review Box2D/);
});

const transform=(x,y,degrees=0)=>({p:[x,y,0],q:[0,0,Math.sin(degrees*Math.PI/360),Math.cos(degrees*Math.PI/360)]});
const shape=(size=1,loadOrder)=>({d2:true,kind:'BoxCollider2D',size:[size,.5,1],loadOrder});
const pose=(b)=>[b.p.x,b.p.y,b.body.angle,b.body.velocity.x,b.body.velocity.y];
const simulate=(doc,driver)=>{
    const scene=polyScene({...structuredClone(doc),world2D:{playerOrder:true,nativeStep:!!driver}},[],driver||{});
    const trace=[];
    for(let i=0;i<100;i++){
        scene.physics.step(.02);
        trace.push(pose(scene.map[1]));
    }
    assert.equal(scene.physics.planar.steps[driver?'native':'script'],100);
    assert(trace.every(a=>a.every(Number.isFinite)));
    return trace;
};
for(const accelerated of [false,true]){
    test((accelerated?'native':'script')+' keeps static world geometry consistent through root order changes',
        {skip:accelerated&&!existsSync(driverPath)&&'Build the host planar driver'},()=>{
            const driver=accelerated?nativePlanar():null;
            const box={id:1,body:{d2:true,gravity:1},...transform(36.5,7,1.5),shapes:[shape(1,2)]};
            const floor={id:2,...transform(36,5),shapes:[shape(9)]};
            const wall={id:3,...transform(40,6,90),body:{d2:true,bodyType:2},shapes:[shape(5,1)]};
            const a=simulate({v:1,nodes:[box,floor,wall]},driver);
            const b=simulate({v:1,nodes:[wall,floor,box]},driver);
            const c=simulate({v:1,nodes:[box,{...floor,...transform(0,0),shapes:[{...shape(9),center:[36,5,0]}]},wall]},driver);
            assert.deepEqual(a,b);
            assert.deepEqual(a,c);
            assert(Math.abs(a.at(-1)[1]-5.5)<.04);
            assert(Math.abs(a.at(-1)[4])<1e-4);
        });
}

function requirePlayer(m,solvers){
    const read=k=>JSON.parse(readFileSync('Validation/'+k+'.json','utf8'));
    const editor=read('mechanisms');
    assert.equal(m.project,editor.project);
    assert.equal(m.pin,editor.commit);
    assert.equal(m.pin,read('projects.lock')[m.project]);
    assert.match(m.unity,/^6000\.7\./);
    assert.equal(m.scenes,54);
    assert.equal(m.results.length,m.scenes);
    assert.equal(new Set(m.results.map(v=>v.name)).size,54);
    assert.equal(m.ranked,1134);
    assert.equal(m.ranked,m.bodies+m.joints+m.colliders);
    assert.equal(m.results.reduce((s,v)=>s+v.dynamic,0),351);
    assert.equal(m.steps,100);
    assert.equal(m.stepSeconds,.02);
    assert.deepEqual(m.checkpoints,[1,10,20,30,40,50,60,70,80,90,100]);
    assert.equal(m.toleranceMm,10);
    assert.equal(m.toleranceDegrees,1);
    assert.equal(m.runs,5);
    for(const name of ['referenceSha256','exportsSha256','editorSha256'])assert.match(m[name],/^[0-9a-f]{64}$/);
    assert.notEqual(m.referenceSha256,m.exportsSha256);
    assert.equal(m.stable,m.scenes);
    assert.equal(m.identical,m.results.filter(r=>r.identical).length);
    for(const k of solvers){
        const rows=m.results.flatMap(r=>{
            assert(r.stable&&r[k].pass,r.name);
            assert.equal(r[k].repetitions.length,m.runs);
            assert(r.dynamic>0);
            for(const t of r[k].repetitions){
                assert(t.pass&&t.maxMm>=0&&t.maxMm<=10&&t.maxDegrees>=0&&t.maxDegrees<=1,r.name);
                assert.equal(t.samples,r.dynamic*m.checkpoints.length);
                assert.equal(t.within,t.samples);
            }
            return r[k].repetitions;
        });
        const total=rows.reduce((s,v)=>s+v.samples,0);
        assert.equal(total,19305);
        assert.deepEqual(m[k],{passed:54,misses:[],within:total,samples:total,
            maxMm:Math.max(...rows.map(x=>x.maxMm)),maxDegrees:Math.max(...rows.map(x=>x.maxDegrees))});
    }
}

test('the original player comparison includes every moving body and all five reference loads',()=>{
    requirePlayer(JSON.parse(readFileSync('Validation/planar-player.json')),['native','script']);
});

test('saved-scene registration matches the player and preserves all three Editor controls',()=>{
    const read=k=>JSON.parse(readFileSync('Validation/'+k+'.json'));
    const m=read('scene-order'),player=read('planar-player');
    const proofs={native:read('simulator/bodies-native'),script:read('simulator/bodies-script')};
    function verify(data=m,p=proofs){
        requirePlayer(data,['native','script','lensNative','lensScript']);
        return verifySceneOrder(data,player,p);
    }
    assert.equal(verify().order.stable,54);
    for(const change of [
        d=>d.seriesSha256.native=d.seriesSha256.script,
        d=>d.results.reverse(),d=>d.results[0].lensScript.repetitions.pop(),
        d=>d.results[0].controls.bundle.native.samples--,d=>delete d.controls.plain,
        d=>d.controls.plain.lensNative.passed++,d=>d.controls.order.native.maxMm++
    ]){
        const q=structuredClone(m);
        change(q);
        assert.throws(()=>verify(q));
    }
    for(const change of [p=>p.methods++,p=>p.warningCount++,p=>p.comparison.ranked--,
        p=>p.comparison.observerSha256='0'.repeat(64),p=>p.comparison.kind='script']){
        const q=structuredClone(proofs);
        change(q.native);
        assert.throws(()=>verify(m,q));
    }
});

test('checkpoint maxima explain both the player tolerances and the independent Editor spread',()=>{
    const read=k=>JSON.parse(readFileSync('Validation/'+k+'.json','utf8'));
    const m=read('planar-player');
    assert.deepEqual(m.units,['mm','degrees']);
    const editor=read('mechanisms').reference.repetitions.differences;
    const peak=(pairs,axis)=>Math.max(...pairs.map(p=>p[axis]));
    const issues=[];
    for(const r of m.results){
        for(const values of [r.variation.editor,r.variation.player,r.native.peaks,r.script.peaks]){
            assert.equal(values.length,m.checkpoints.length);
            for(const p of values)assert(p.length===2&&p.every(v=>Number.isFinite(v)&&v>=0));
        }
        for(const mode of ['native','script']){
            const s=r[mode];
            assert.equal(peak(s.peaks,0),Math.max(...s.repetitions.map(t=>t.maxMm)));
            assert.equal(peak(s.peaks,1),Math.max(...s.repetitions.map(t=>t.maxDegrees)));
        }
        const player=r.variation.player,preview=r.variation.editor;
        assert.equal(r.stable,peak(player,0)<=10&&peak(player,1)<=1);
        if(r.identical)assert(player.every(([mm,degrees])=>!mm&&!degrees));
        if(peak(preview,0)>10||peak(preview,1)>1){
            const row=editor.find(x=>x.scene===r.name);
            assert(row,r.name);
            assert(Math.abs(row.positionSpreadMm-peak(preview,0))<=.0001);
            assert(Math.abs(row.angleSpreadDegrees-peak(preview,1))<=.0001);
            issues.push(r.name);
        }
    }
    assert.deepEqual(issues.sort(),editor.map(e=>e.scene).sort());
});

test('the focused Simulator comparison rechecks source, order, elapsed frames and solver selection',()=>{
    const rows=JSON.parse(readFileSync('Validation/planar-simulator.json','utf8'));
    const report=verifyPlanarReplays(rows);
    assert.equal(report.scenes,24);
    assert.equal(report.groups.length,3);
    assert.equal(report.steps,report.groups.reduce((s,g)=>s+g.steps,0));
    assert(report.steps>0);
    assert(report.both<=report.rate&&report.both<=report.p95);
    for(const change of [
        r=>r.pop(),
        r=>r.reverse(),
        r=>{r[1].packageSha256=r[0].packageSha256;},
        r=>{r[1].comparison.sources['Interop/DynamicsTrace.js']='0'.repeat(64);},
        r=>{r[2].comparison.entries[8][0]+=1e6;},
        r=>{const sections=r[0].comparison.sections; delete sections[Object.keys(sections)[0]];},
        r=>{Object.values(r[2].comparison.steps)[3].script=1;},
        r=>{r[1].comparison.steps=Object.fromEntries(Object.entries(r[1].comparison.steps).reverse());}
    ]){
        const fresh=structuredClone(rows);
        change(fresh);
        assert.throws(()=>verifyPlanarReplays(fresh),assert.AssertionError,String(change));
    }
});
