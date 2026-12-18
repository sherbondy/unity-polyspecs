// Use only the private validated Unity projects created by mechanisms.py.
// Never publish the per-body exports, generated Lenses or upstream source.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fromProject,polyScene,root} from './runtime.mjs';
import {matchingEditor,editorOf} from './unity-version.mjs';
import {capture,project,pin,json,hash,local} from './mechanism-lab.mjs';
import {nativePlanar} from './planar-host.mjs';
import {verifiedPhysics} from './route-evidence.mjs';

assert(process.env.POLYSPECS_TEST_PLANAR!=='1','Run without POLYSPECS_TEST_PLANAR to compare both solvers');
const accelerated=nativePlanar();
const metrics=()=>({samples:0,within1mmAnd1deg:0,within1cmAnd1deg:0,maxPositionErrorMm:0,maxAngleErrorDegrees:0});
function update(counter,d,a){
    counter.samples++;
    if(d<=.001&&a<=1)counter.within1mmAnd1deg++;
    if(d<=.01&&a<=1)counter.within1cmAnd1deg++;
    counter.maxPositionErrorMm=Math.max(counter.maxPositionErrorMm,1000*d);
    counter.maxAngleErrorDegrees=Math.max(counter.maxAngleErrorDegrees,a);
}
function compare(dir,rows,file='reference.json',native=false){
    // Always use the first direct capture as the primary reference. Record
    // the spread across all runs separately. Never select a best match.
    const repeats=file==='reference.json'?5:1;
    const extra=Array.from({length:repeats},()=>({within1cmAnd1deg:0,dynamic:metrics()}));
    const differences=[];
    let stable=0,every=0,stableWithin=0;
    const all=metrics(),dynamic=metrics(),first=metrics(),groups={},misses=[];
    let compared=0,within1cmAnd1deg=0,withoutDynamicBody=0;
    for(const test of rows){
        const g=groups[test.group]??={scenes:0,compared:0,within1cmAnd1deg:0,dynamic:metrics()};
        g.scenes++;
        if(test.status==='no-dynamic'){withoutDynamicBody++;continue}
        assert.equal(test.status,'compared');
        const folder=resolve(dir,test.name);
        const doc=json(resolve(folder,'scene.json'));
        if(repeats>1)assert.equal(test.repeats,repeats);
        const refs=extra.map((_,k)=>json(resolve(folder,k?'reference-'+k+'.json':file)));
        for(const sample of refs)assert.equal(sample.length,12);
        const ref=refs[0];
        const results=extra.map(()=>true);
        let pGap=0,rGap=0;
        doc.world2D.nativeStep=native;
        const s=polyScene(doc,[],native?accelerated:{});
        const bodies=Array.from({length:test.bodies},(_,i)=>s.find('Body '+i));
        const live=new Set(bodies.filter(n=>s.active(n)&&n.body.simulated&&n.body.bodyType===0));
        assert.equal(live.size,test.dynamic,test.name);
        let max=0,turn=0;
        for(let i=0;i<=100;i++){
            if(i)s.physics.step(.02);
            if(i>1&&i%10)continue;
            const row=ref[i<2?i:1+i/10];
            assert.equal(row.length,bodies.length);
            for(const [j,n] of bodies.entries()){
                const w=s.world(n),a=2*Math.atan2(w.q.z,w.q.w)*180/Math.PI;
                const [x,y,angle]=row[j];
                const d=Math.hypot(x-w.p.x,y-w.p.y);
                const da=Math.abs(((angle-a+180)%360+360)%360-180);
                assert(Number.isFinite(d+da),test.name);
                if(!i){
                    assert(d<.0001&&da<.01,'Initial pose differs in '+test.name);continue;
                }
                update(all,d,da);
                if(!live.has(n))continue;
                for(const [k,set] of refs.entries()){
                    const entry=set[i<2?i:1+i/10];
                    assert.equal(entry.length,bodies.length);
                    const [px,py,ra]=entry[j];
                    const e=Math.hypot(px-w.p.x,py-w.p.y);
                    const t=Math.abs(((ra-a+180)%360+360)%360-180);
                    assert(Number.isFinite(e+t));
                    update(extra[k].dynamic,e,t);
                    if(e>.01||t>1)results[k]=false;
                    for(let previous=0;previous<k;previous++){
                        const [x0,y0,r0]=refs[previous][i<2?i:1+i/10][j];
                        pGap=Math.max(pGap,Math.hypot(px-x0,py-y0));
                        rGap=Math.max(rGap,Math.abs(((ra-r0+180)%360+360)%360-180));
                    }
                }
                update(g.dynamic,d,da);update(dynamic,d,da);
                if(i===1)update(first,d,da);
                max=Math.max(max,d);turn=Math.max(turn,da);
            }
        }
        const counts=s.physics.planar.steps;
        assert.equal(counts.script,native?0:100,test.name);
        assert.equal(counts.native,native?100:0,test.name);
        for(let k=0;k<repeats;k++)if(results[k])extra[k].within1cmAnd1deg++;
        if(results.every(Boolean))every++;
        if(pGap<=.01&&rGap<=1){
            stable++;
            if(results.every(Boolean))stableWithin++;
        }
        if(pGap>.001||rGap>.1||results.some(x=>x!==results[0]))
            differences.push({scene:test.name,positionSpreadMm:1000*pGap,angleSpreadDegrees:rGap,passes:results.filter(Boolean).length});
        compared++;g.compared++;
        if(max<=.01&&turn<=1){within1cmAnd1deg++;g.within1cmAnd1deg++}
        else misses.push({scene:test.name,maxPositionErrorMm:1000*max,maxAngleErrorDegrees:turn});
    }
    return {scope:'Serialized physics only. No scripts, renderers, initial velocities from gameplay or player input. 100 steps at 20 ms. Compare step 1 and every tenth step. A scene passes when every active dynamic body stays within both limits.',
        compared,withoutDynamicBody,within1cmAnd1deg,first,dynamic,all,groups,misses,
        repetitions:{count:repeats,alwaysWithin1cmAnd1deg:every,stableScenes:stable,stableAndAlwaysWithin:stableWithin,
            scope:'Maximum pairwise differences between Unity runs at the same body and step. A stable scene stays within 1 cm and 1 degree. List changes over 1 mm, 0.1 degree or differing pass outcomes.',
            runs:extra,differences}};
}
function run(dir,rows,native=false){
    let steps=0;
    let compiled=0,ran=0,frames=0,peakObjects=0,animated=0,immediate=0;
    const failures=[];
    for(const row of rows){
        if(row.status!=='compiled'){failures.push(row.name);continue}
        assert.equal(row.missing,0);
        compiled++;if(row.imgui)immediate++;
        const app=fromProject(resolve(dir,row.name,'Project'),native?accelerated:{}),s=app.state;
        let movement=false;
        try{
            for(let i=0;i<120;i++){
                app.tick(1,1/60);
                peakObjects=Math.max(peakObjects,s.nodes.length);
                for(const n of s.physical)if(n.body?.d2&&!n.dead&&s.active(n)){
                    const w=s.world(n),b=n.body;
                    assert(Number.isFinite(w.p.x+w.p.y+w.q.w+b.velocity.x+b.velocity.y+b.angular.z));
                    if(b.velocity.x||b.velocity.y||b.angular.z)movement=true;
                }
                frames++;
            }
            assert.equal(s.exceptionCount||0,0,row.name);
            assert(!app.logs.some(line=>line.startsWith('Physics2D | script solver:')),row.name);
            if(s.physics.planar){
                assert(s.doc.world2D.nativeStep,row.name);
                const n=s.physics.planar.steps;
                assert.equal(native?n.script:n.native,0,row.name);
                steps+=native?n.native:n.script;
            }
            if(movement)animated++;
            ran++;
        }catch(error){
            failures.push(row.name);console.error(row.name,error.message);
        }
    }
    return {scope:'Independent generated Bridge.js programs. Original behaviours and prefabs. 120 frames at 60 Hz in the local JS runner. No renderer or input. Successful runs require finite active rigidbody motion and no thrown exception.',
        backend:native?'native':'script',compiled,ran,frames,steps,peakObjects,scenesWithMotion:animated,immediate,failures};
}
function simulator(dir,rows){
    const batches=json(resolve(dir,'batches.json'));
    const labels=[],sizes=[];
    let frames=0,scenes=0,controls=0,native=0;
    const rates={};
    for(const batch of batches){
        assert.equal(batch.label,'physics-'+String(labels.length+1).padStart(2,'0'));
        assert.equal(batch.start,scenes);
        assert(batch.accepted&&batch.signature);
        const path=resolve(dir,batch.label);
        const proof=json(resolve(root,'Validation/simulator',batch.label+'.json'));
        matchingEditor([proof],unity);
        assert(proof.signatureVerified&&proof.nativeBytes>0&&!proof.errors);
        assert.equal(proof.packageSha256,hash(resolve(path,'PolySpecs.spk')));
        assert.equal(proof.scriptSha256,hash(resolve(path,'Project/Assets/Bridge.js')));
        assert.equal(batch.bytes,proof.packageBytes);
        assert(batch.bytes<=25_000_000);
        const doc=json(resolve(path,'scene.json'));
        const input=rows.slice(scenes,scenes+batch.scenes);
        assert.deepEqual(doc.scenes.map(entry=>entry.name),input.map(item=>item.name));
        assert.equal(proof.warningCount,0);
        for(const file of ['Editor/DynamicsBundles.cs','Interop/DynamicsTrace.js'])
            assert.equal(proof.comparison.sources[file],hash(resolve(root,'Validation',file)));
        const measured=verifiedPhysics(proof.comparison,input.map(item=>item.name));
        Object.assign(rates,measured.reports);
        native+=measured.native;
        const ui=input.filter(item=>item.imgui).length;
        const steps=batch.scenes*60;
        assert(proof.checkpoints.includes(batch.scenes+' scenes | '+steps+' frames | '+ui+' controls | physics catalog PASS'));
        controls+=ui;scenes+=batch.scenes;frames+=steps;
        sizes.push(batch.bytes);labels.push(batch.label);
    }
    assert.equal(scenes,rows.length);
    assert.equal(Object.keys(rates).length,scenes);
    const timed=Object.values(rates);
    const timing={scope:'First scene has 59 intervals between its 60 updates. Each later scene includes the transition and 60 updates. Functional results are independent of the 30 fps mean and 95th-percentile targets.',
        target:30,meanPass:timed.filter(t=>t.meetsRate).length,
        p95Pass:timed.filter(t=>t.meetsP95).length,both:timed.filter(t=>t.meetsP95&&t.meetsRate).length,rates};
    return {scope:'Lens Studio Simulator. Multi-scene builds at 16:9 with the macOS native module. 60 frames per scene, finite active body checks, three IMGUI edits and generated mesh counts. Signed SPKs verified separately.',
        labels,scenes,frames,controls,native,timing,smallestBytes:Math.min(...sizes),largestBytes:Math.max(...sizes)};
}
const physics=local('Mechanisms','trials'),behaviours=local('Dynamics','behaviours');
const dataRows=capture(physics),codeRows=capture(behaviours);
assert.deepEqual(codeRows.map(r=>r.name),dataRows.map(r=>r.name));
// Read the export reports themselves. A project can be upgraded
// while previous captures still exist under Builds.
const versions=(base,rows)=>rows.filter(r=>r.status!=='no-dynamic')
    .map(r=>json(resolve(base,r.name,'report.json')));
const unity=matchingEditor([...versions(physics,dataRows),...versions(behaviours,codeRows)],editorOf());
const report={project,commit:pin,unity,subset:'OldPhysics2D',scenes:codeRows.length,
    inputs:'Scenes, prefabs, physics materials and 48 example C# files. No third-party visual assets, audio or project settings. No visual parity or hardware claim.',
    reference:compare(physics,dataRows),accelerated:compare(physics,dataRows,'reference.json',true)};
report.reference.capture='OpenPreviewScene on the original scene. All body types, active states and starting poses checked against the exporter.';
const control=compare(physics,dataRows,'reparented.json');
assert.equal(control.compared,report.reference.compared);
assert.equal(control.dynamic.samples,report.reference.dynamic.samples);
report.reparented={capture:'Earlier protocol retained for comparison. Moving all roots into a new preview scene can change joint and contact order or detach old composite sources.',
    compared:control.compared,within1cmAnd1deg:control.within1cmAnd1deg,dynamic:control.dynamic,misses:control.misses};
if(!process.argv.includes('--reference-only')){
    report.behaviours=run(behaviours,codeRows);
    report.acceleratedBehaviours=run(behaviours,codeRows,true);
    for(const baseline of [report.behaviours,report.acceleratedBehaviours]){
        assert.equal(baseline.ran,94);
        assert.deepEqual(baseline.failures,[]);
        assert(baseline.steps>0);
    }
    assert.equal(report.behaviours.steps,report.acceleratedBehaviours.steps);
    report.simulator=simulator(local('Dynamics','series'),codeRows);
}
const data=JSON.stringify(report,(_,value)=>typeof value==='number'?Number(value.toFixed(4)):value,2)+'\n';
if(process.argv.includes('--write')){
    assert(report.behaviours&&report.simulator);
    writeFileSync(resolve(root,'Validation/mechanisms.json'),data);
}else process.stdout.write(data);
