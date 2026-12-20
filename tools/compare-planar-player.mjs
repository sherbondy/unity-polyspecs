// Independently compare all five loads in a local Unity player with both
// exported physics solvers. Preserve the original five preview references.
import assert from 'node:assert/strict';
import {readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {basename,dirname,join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {polyScene,root} from './runtime.mjs';
import {nativePlanar} from './planar-host.mjs';
import {capture,local,json,pin,project} from './mechanism-lab.mjs';
import {editorOf} from './unity-version.mjs';

import {loadSeries} from './world-series.mjs';
const saved=process.argv.includes('--saved');
const parent=resolve(root,'.work/Unity67/Mechanisms/Builds');
const trial=local('Mechanisms','trials');
const list=capture(trial).filter(r=>r.status==='compared');
assert.equal(list.length,54);
assert(process.argv.includes('--unity67')&&process.env.POLYSPECS_TEST_PLANAR!=='1');
const dir=resolve(process.argv[2]);
assert.equal(dir,realpathSync(dir));
assert(/^[a-f0-9]{32}$/.test(basename(dir))&&/^PlayerOrder-[a-f0-9]{32}$/.test(basename(dirname(dir))));
assert.equal(dirname(dirname(dir)),parent);
const info=json(join(dirname(dir),'inputs.json'));
assert.equal(info.unity,editorOf());
assert.equal(info.src,trial);
assert.deepEqual(info.names,list.map(n=>n.name).sort());
assert.equal(dirname(dir),readFileSync(join(parent,'selected-order.txt'),'utf8').trim());
const compiled=readFileSync((saved?join(parent,'latest-defaults.txt'):join(dirname(dir),'latest-exports.txt')),'utf8').trim();
assert.equal(dirname(compiled),saved?parent:dirname(dir));
assert.equal(realpathSync(compiled),compiled);
assert((saved?/^SceneDefaults-[a-f0-9]{32}$/:/^Exports-[a-f0-9]{32}$/).test(basename(compiled)));
const wrapped=(a,b)=>Math.abs(((a-b+180)%360+360)%360-180);
const digest=()=>createHash('sha256');
const native=nativePlanar();
const sha1=digest(),sha2=digest(),sha3=digest();
function checked(folder,name,key){
    const path=join(folder,name);
    assert.equal(realpathSync(path),path);
    const bytes=readFileSync(path);
    key.update(name).update('\0').update(bytes).update('\0');
    return JSON.parse(bytes);
}
function measure(row,source,accelerate){
    const doc=structuredClone(source);
    doc.world2D.nativeStep=accelerate;
    const s=polyScene(doc,[],accelerate?native:{});
    const nodes=new Map(s.nodes.map(n=>[n.id,n]));
    const bodies=row.ids.map(id=>nodes.get(id));
    assert(bodies.every(b=>b?.body?.d2));
    const moving=bodies.map(b=>!!(s.active(b)&&b.body.simulated&&b.body.bodyType===0));
    assert.equal(moving.filter(Boolean).length,row.dynamic,row.name);
    const frames=[];
    for(let t=0;t<=100;t++){
        if(t)s.physics.step(.02);
        if(t>1&&t%10)continue;
        frames.push(bodies.map(body=>{
            const w=s.world(body);
            return [w.p.x,w.p.y,2*Math.atan2(w.q.z,w.q.w)*180/Math.PI];
        }));
    }
    const steps=s.physics.planar.steps;
    assert.equal(steps.script,accelerate?0:100,row.name);
    assert.equal(steps.native,accelerate?100:0,row.name);
    return {moving,frames};
}
function reference(row,index,doc){
    const r=checked(dir,row.name+'-'+index+'.json',sha2);
    assert.equal(r.scene,row.name);
    assert.deepEqual(Object.keys(r).sort(),['bounceThreshold','frames','gravity','moving','order',
        'positionIterations','scene','unity','velocityIterations']);
    assert.equal(r.unity,info.unity);
    assert.equal(r.frames.length,12);
    assert.equal(r.moving.length,row.bodies);
    assert.equal(r.moving.filter(Boolean).length,row.dynamic);
    assert.deepEqual(r.gravity,[0,-9.81]);
    for(const method of ['velocityIterations','positionIterations','bounceThreshold'])
        assert.equal(r[method],doc.world2D[method]);
    for(const frame of r.frames){
        assert.equal(frame.length,row.bodies);
        assert(frame.every(p=>p.length===3&&p.every(Number.isFinite)));
    }
    for(const field of ['body','collider','joint']){
        const a=r.order[field];
        assert.deepEqual([...a].sort((x,y)=>x-y),a.map((_,i)=>i+1));
    }
    assert.equal(r.order.body.length,row.bodies);
    assert.equal(r.order.joint.length,row.joints);
    assert.equal(r.order.collider.length,row.colliders);
    assert(r.moving.every(x=>typeof x==='boolean'));
    return r;
}
// A standalone build need not preserve the order of scene roots returned
// by OpenPreviewScene. Identify each body once, before either world steps.
// No later poses enter this association. Ambiguity is a test failure.
function indexBodies(name,expected,moving,r){
    const start=r.frames[0];
    const slots=expected.map(([x,y,t],i)=>{
        const candidates=[];
        for(const [k,[u,v,a]] of start.entries()){
            if(moving[i]===r.moving[k]&&Math.hypot(x-u,y-v)<.0001&&wrapped(t,a)<.01)candidates.push(k);
        }
        assert.equal(candidates.length,1,'Initial identity for '+name+' body '+i);
        return candidates[0];
    });
    assert.equal(new Set(slots).size,start.length,'Body count for '+name);
    const map=values=>slots.map(i=>values[i]);
    return {...r,moving:map(r.moving),frames:r.frames.map(map),order:{...r.order,body:map(r.order.body)},
        reordered:slots.some((j,i)=>i!==j)};
}
function stats(){
    return {samples:0,within:0,maxMm:0,maxDegrees:0};
}
function record(acc,mm,angle){
    assert(Number.isFinite(mm+angle));
    acc.samples++;
    if(mm<=10&&angle<=1)acc.within++;
    acc.maxMm=Math.max(acc.maxMm,mm);
    acc.maxDegrees=Math.max(acc.maxDegrees,angle);
}
function compare(name,a,b,out,peak){
    assert.deepEqual(a.moving,b.moving,name);
    let good=true;
    for(let k=0;k<12;k++)for(const [index,[x,y,t]] of a.frames[k].entries()){
        const [u,v,r]=b.frames[k][index];
        const d=Math.hypot(x-u,y-v)*1000,w=wrapped(t,r);
        if(!k){
            assert(d<.1&&w<.01,'Initial order or body mismatch in '+name+' at '+index+' error '+d+' mm '+w+'°');
            continue;
        }
        if(!a.moving[index])continue;
        record(out,d,w);
        if(peak)record(peak[k-1],d,w);
        if(d>10||w>1)good=false;
    }
    return good;
}

// The aggregate is generated only from a real standalone player and the
// exports prepared from that same build. Comparing all five runs avoids
// selecting an easier run when the engine changes constraint order.
const runs=5;
const metadata=checked(compiled,'exports.json',sha1);
assert.deepEqual(metadata.map(r=>r.name),info.names);
const rows=new Map(list.map(r=>[r.name,r]));
const totals={bodies:0,dynamic:0,joints:0,colliders:0,ranked:0};
const round=x=>Number(x.toFixed(6));
const checkpoints=[1,10,20,30,40,50,60,70,80,90,100];
// At each checkpoint, record only the largest errors over the moving
// bodies. The published report contains neither transforms nor scene data.
function profileSteps(comparisons){
    const peak=checkpoints.map(()=>stats());
    for(const [a,b] of comparisons)compare(a.scene??b.scene,a,b,stats(),peak);
    return peak.map(({maxMm,maxDegrees})=>[round(maxMm),round(maxDegrees)]);
}
function differenceBetweenLoads(refs){
    return profileSteps(refs.flatMap((r,i)=>refs.slice(i+1).map(x=>[r,x])));
}
function previewLoads(row){
    const folder=join(trial,row.name);
    sha3.update(row.name).update('\0');
    const doc=checked(folder,'scene.json',sha3);
    doc.world2D.nativeStep=false;
    const game=polyScene(doc,[],{});
    const bodies=Array.from({length:row.bodies},(_,i)=>game.find('Body '+i));
    const moving=bodies.map(n=>!!(game.active(n)&&n.body.simulated&&n.body.bodyType===0));
    assert.equal(moving.filter(Boolean).length,row.dynamic);
    const initial=bodies.map(n=>{
        const w=game.world(n);
        return [w.p.x,w.p.y,2*Math.atan2(w.q.z,w.q.w)*180/Math.PI];
    });
    return Array.from({length:runs},(_,i)=>{
        const frames=checked(folder,i?'reference-'+i+'.json':'reference.json',sha3);
        assert.equal(frames.length,checkpoints.length+1);
        for(const values of frames){
            assert.equal(values.length,row.bodies);
            assert(values.every(p=>p.length===3&&p.every(Number.isFinite)));
        }
        for(const [j,[x,y,t]] of initial.entries()){
            const [u,v,a]=frames[0][j];
            assert(Math.hypot(x-u,y-v)<.0001&&wrapped(t,a)<.01,row.name);
        }
        return {scene:row.name,frames,moving};
    });
}
function finish(v,ok){
    return {samples:v.samples,within:v.within,pass:ok,maxMm:round(v.maxMm),maxDegrees:round(v.maxDegrees)};
}
function score(name,observed,refs){
    const repetitions=refs.map(r=>{
        const v=stats();
        return finish(v,compare(name,observed,r,v));
    });
    return {pass:repetitions.every(r=>r.pass),repetitions,
        peaks:profileSteps(refs.map(r=>[observed,r]))};
}
const series=saved?loadSeries(parent,info.names,info.unity):null;
const report=[];
for(const m of metadata){
    const row=rows.get(m.name),name=row.name;
    for(const k of ['bodies','joints','colliders'])assert.equal(m[k],row[k],name);
    assert.equal(m.ids.length,row.bodies);
    assert.equal(new Set(m.ids).size,row.bodies);
    assert.equal(row.repeats,runs);
    assert(!m.diagnostics.includes('PS350'),name+' used fallback order');
    assert.equal(m.ranked,row.bodies+row.joints+row.colliders,name+' lost registrations');
    const input={...row,ids:m.ids,ranked:m.ranked};
    for(const k of Object.keys(totals))totals[k]+=input[k];
    const doc=checked(join(compiled,name),'scene.json',sha1);
    const build=json(join(compiled,name,'report.json'));
    assert.equal(build.unity,info.unity);
    assert.equal(build.scene,name);
    assert.equal(build.playerRankedPhysics,saved?0:m.ranked);
    if(saved){
        assert.equal(build.sceneRankedPhysics,m.ranked);
        assert(!build.playerPrepared);
    }
    assert.equal(doc.physicsVersion,67);
    assert.deepEqual(doc.nodes.filter(n=>n.body?.d2).map(n=>n.id),m.ids);
    const nativeSteps=measure(input,doc,true),scriptSteps=measure(input,doc,false);
    const refs=Array.from({length:runs},(_,i)=>indexBodies(name,nativeSteps.frames[0],nativeSteps.moving,reference(input,i,doc)));
    const dynamic=row.dynamic;
    const stable=refs.every((r,i)=>refs.slice(i+1).every(other=>compare(name,r,other,stats())));
    const identical=refs.every(r=>JSON.stringify(r.frames)===JSON.stringify(refs[0].frames));
    const extra={};
    if(saved){
        // A combined export can change root traversal. Identify components
        // by the initial physical pose alone, once, just as for the player.
        const align=r=>indexBodies(name,nativeSteps.frames[0],nativeSteps.moving,{...r,order:{body:input.ids}});
        const lens={
            lensNative:align(series.observed.native.rows.get(name)),
            lensScript:align(series.observed.script.rows.get(name))
        };
        for(const [key,v] of Object.entries(lens))extra[key]=score(name,v,refs);
        extra.controls={};
        for(const [kind,control] of Object.entries(series.controls)){
            const loaded=control.rows.get(name).map(align);
            const consistent=loaded.every((r,i)=>loaded.slice(i+1).every(other=>compare(name,r,other,stats())));
            const paired=Object.entries({native:nativeSteps,script:scriptSteps,...lens}).map(([k,v])=>{
                const acc=stats();
                const pass=loaded.map(r=>compare(name,v,r,acc)).every(Boolean);
                return [k,finish(acc,pass)];
            });
            extra.controls[kind]={stable:consistent,...Object.fromEntries(paired)};
        }
    }
    report.push({name,dynamic,stable,identical,...extra,
        variation:{player:differenceBetweenLoads(refs),editor:differenceBetweenLoads(previewLoads(row))},
        native:score(name,nativeSteps,refs),script:score(name,scriptSteps,refs)});
}
function profile(k){
    const reps=report.flatMap(r=>r[k].repetitions);
    const misses=report.filter(r=>!r[k].pass).map(r=>r.name);
    return {
        passed:report.length-misses.length,misses,
        within:reps.reduce((sum,r)=>sum+r.within,0),
        samples:reps.reduce((sum,r)=>sum+r.samples,0),
        maxMm:Math.max(...reps.map(r=>r.maxMm)),
        maxDegrees:Math.max(...reps.map(r=>r.maxDegrees))
    };
}
const summary={
    project,pin,unity:info.unity,
    scope:'Standalone macOS player with 54 original data-only scenes and 5 independent loads per scene. No game scripts or visuals. Each PolySpecs solver steps a fresh world once per scene. Match bodies at the initial pose and require every moving body to pass against all 5 loads.',
    input:'Production player metadata reader and scene export from the retained reference build. No asset callbacks. No device or Simulator timing.',
    scenes:report.length,...totals,runs,stepSeconds:.02,steps:100,
    checkpoints,units:['mm','degrees'],
    peaks:'Each pair contains independent maximum position and rotation errors at the indicated step, across all moving bodies and all five player loads. Variation compares all pairs of loads within Unity alone, separately for player and Editor.',
    toleranceMm:10,toleranceDegrees:1,
    stable:report.filter(r=>r.stable).length,identical:report.filter(r=>r.identical).length,
    native:profile('native'),script:profile('script'),
    referenceSha256:sha2.digest('hex'),exportsSha256:sha1.digest('hex'),editorSha256:sha3.digest('hex')
};
if(saved){
    summary.scope='54 dynamic scenes. Each solver runs in an isolated host world and as a single sequence of level loads in Lens Studio Simulator. Compare all moving bodies with five loads per scene in a macOS player and three Unity Editor series.';
    summary.input='Saved scene export without preparing a player. Data-only levels, one 20 ms step repeated 100 times. No game scripts, visuals, device or real-time claim.';
    summary.lensNative=profile('lensNative');
    summary.lensScript=profile('lensScript');
    summary.controls={};
    for(const kind of Object.keys(series.controls)){
        const data=report.map(r=>({name:r.name,...r.controls[kind]}));
        const row=summary.controls[kind]={stable:data.filter(r=>r.stable).length,unstable:data.filter(r=>!r.stable).map(r=>r.name)};
        for(const k of ['native','script','lensNative','lensScript']){
            const misses=data.filter(r=>!r[k].pass).map(r=>r.name);
            row[k]={passed:data.length-misses.length,misses,
                samples:data.reduce((n,r)=>n+r[k].samples,0),
                within:data.reduce((n,r)=>n+r[k].within,0),
                maxMm:Math.max(...data.map(r=>r[k].maxMm)),maxDegrees:Math.max(...data.map(r=>r[k].maxDegrees))};
        }
    }
    summary.seriesSha256=series.hashes;
}
console.log(JSON.stringify(summary,null,2));
if(process.argv.includes('--write')){
    const file=resolve(root,saved?'Validation/scene-order.json':'Validation/planar-player.json');
    writeFileSync(file,JSON.stringify({...summary,results:report},null,2)+'\n');
}
