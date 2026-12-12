// Run only with the local verification project. No original or compiled vendor
// code is redistributed. Results are scalar maximum errors across all frames.
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,realpathSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import assert from 'node:assert/strict';
import {play,root,polyMath,fromProject} from './runtime.mjs';

const builds=resolve(root,'.work/SampleLab/Builds');
const folder=realpathSync(readFileSync(join(builds,'current-behaviour.txt'),'utf8').trim());
assert.ok(folder.startsWith(realpathSync(builds)+sep+'Behaviour-'));
const data=path=>JSON.parse(readFileSync(path,'utf8'));
const manifest=data(join(root,'Validation/behaviours.lock.json'));
const report=data(join(folder,'Output/report.json'));
const frames=data(join(folder,'unity.json'));
const extras=data(join(folder,'supplemental.json'));
const source=process.argv.includes('--current-runtime');
assert.ok(!source||!process.argv.includes('--write'),'Validation evidence requires emitted code');
const {state,doc,logs,messages}=source?play(join(folder,'Output')):fromProject(join(folder,'Output/Project'));
const {ar}=polyMath();
const tolerance={position:.0005,rotationDeg:.05,scale:.0001,velocity:.0005,angular:.001,order:0,parameter:0};
const rows=new Map(),checks=new Map();
for(const entry of manifest){
    const name=entry.type.split('.').at(-1);
    const result={type:entry.type,project:entry.project,errors:{},compiled:!!doc.types[entry.type.replace(/^UnityEngine\./,'')]};
    rows.set(name,result);
    for(const key of [name,...extras[name]||[]])checks.set(key,result);
}
const nodes=new Map(state.nodes.map(n=>[n.name,n]));
function distance(a,b){return Math.hypot(...a.map((x,i)=>x-b[i]))}
function angle(a,b){
    const dot=a.reduce((sum,x,i)=>sum+x*b[i],0);
    return 360/Math.PI*Math.acos(Math.min(1,Math.abs(dot)/(Math.hypot(...a)*Math.hypot(...b))));
}
let ticks=0;
const issues=[];
let index=0;
for(const frame of frames){
    ++index;
    state.tick(frame.dt);
    assert.ok(Math.abs(frame.t-state.time.time)<.00001,'Render clock divergence');
    ticks=Math.round(state.time.fixedTime/doc.dt)+1;
    assert.equal(ticks,frame.steps,'Fixed step count');
    assert.ok(Math.abs(frame.fixedTime-state.time.fixedTime)<.00001);
    for(const [key,item] of Object.entries(frame.samples)){
        const node=nodes.get(key);
        assert.ok(node,'Missing subject '+key);
        const row=checks.get(key);
        const w=state.world(node);
        const differences={position:distance(item.p,ar(w.p)),rotationDeg:angle(item.q,ar(w.q)),scale:distance(item.s,ar(w.s))};
        if(item.v)differences.velocity=distance(item.v,ar(node.body.velocity));
        if(item.a)differences.angular=distance(item.a,ar(node.body.angular));
        if(item.parameter!==undefined)differences.parameter=Math.abs(item.parameter-state.call('Animator','GetInteger',node.animator,['state']));
        if(item.order!==undefined)differences.order=Math.abs(item.order-node.order);
        for(const [k,d] of Object.entries(differences)){
            assert.ok(Number.isFinite(d),key+' '+k+' at '+index);
            if(row)row.errors[k]=Math.max(row.errors[k]||0,d);
            if(d>tolerance[k]&&!issues.some(x=>x.key===key&&x.k===k)){
                const actual={p:w.p,q:w.q,s:w.s,v:node.body?.velocity,a:node.body?.angular,order:node.order};
                issues.push({key,k,frame:index,d});
                if(process.argv.includes('--verbose'))console.log({key,k,frame:index,d,item,actual});
            }
        }
    }
}
const behaviours=[...rows.values()].map(row=>{
    const pass=row.compiled&&Object.keys(row.errors).length>=3&&Object.entries(row.errors).every(([k,v])=>v<=tolerance[k]);
    const errors=Object.fromEntries(Object.entries(row.errors).map(([k,v])=>[k,Number(v.toPrecision(5))]));
    return {...row,errors,pass};
});
for(const row of behaviours.filter(e=>!e.pass))console.log(row.type,JSON.stringify(row.errors),row.compiled?'':'excluded');
const summary={unity:report.unity,frames:frames.length,subjects:checks.size,fixedSteps:ticks,
    projects:new Set(manifest.map(r=>r.project)).size,matched:behaviours.filter(b=>b.pass).length,
    tested:behaviours.length,scripts:report.scripts,methods:report.methods,packageBytes:report.packageBytes,
    accepted:report.accepted,signatureVerified:report.signatureVerified,sha256:report.sha256};
console.log(summary);
if(issues.length)console.log(issues);
assert.deepEqual(messages,[["checks.motion","PASS"]],"Missing fixed-step validation signal");
assert.equal(logs.length,0);
assert.equal(frames.length,120);
assert.ok(report.accepted&&report.signatureVerified);
assert.deepEqual(report.issues,[]);
assert.equal(summary.matched,manifest.length);
assert.deepEqual(issues,[]);
if(process.argv.includes('--write')){
    execFileSync('python3',[join(root,'tools/behaviours.py'),'--check'],{stdio:'inherit'});
    writeFileSync(join(root,'Validation/behaviours.json'),JSON.stringify({summary,tolerance,behaviours},null,2)+'\n');
}
