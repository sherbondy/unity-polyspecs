// Run only on the trusted, locally built scene. Publish the measured positions
// of our primitives and event counts, never the source project or its program.
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {fromProject} from './runtime.mjs';

const base=readFileSync('.work/SampleLab/Builds/latest-motion.txt','utf8').trim();
const read=f=>JSON.parse(readFileSync(f,'utf8'));
const sha=f=>createHash('sha256').update(readFileSync(join(base,f))).digest('hex');
const report=read(join(base,'report.json')),ref=read(join(base,'reference.json'));
const proof=read('Validation/simulator/courier.json');
assert(report.accepted&&report.signatureVerified&&report.packageBytes<=25_000_000);
assert.equal(sha('PolySpecs.spk'),report.sha256);
assert.equal(proof.packageSha256,report.sha256);
assert.equal(proof.scriptSha256,sha('Project/Assets/Bridge.js'));
assert(!proof.errors&&!proof.warningCount&&proof.checkpoints.some(v=>v.endsWith('crouch, release, jumps and reversal PASS')));
assert.deepEqual(report.issues,[]);
assert.equal(ref.frames.length,240);
assert.equal(ref.physics.length,181);
assert(Math.abs(ref.fixedStep-1/50)<1e-7);
const app=fromProject(join(base,'Project'));
const {state:s}=app;
const frames=[],physics=[],changes=[];
const scale=1e8;
const measure=values=>values.map(k=>Math.round(k*scale));
const xyz=p=>[p.x,p.y,p.z];
function distance(a,b){return Math.hypot(...a.map((v,i)=>v-b[i]))}
let maxPath=0,maxBody=0,maxAngle=0,maxKnot=0,maxBasis=0,maxLength=0;
const runner=s.find('Runner'),lead=s.find('Courier'),driver=s.find('Motion input').scripts[0];
function observe(){
    const k=driver.step;
    assert.equal(k,physics.length);
    const [step,x,y,...events]=ref.physics[k];
    assert.equal(step,k);
    assert.deepEqual([runner.s.x,driver.landings,driver.crouches,driver.releases],events,'Facing or callbacks at '+k);
    const error=Math.hypot(runner.p.x-x,runner.p.y-y);
    assert(error<1e-5,'Body at '+k);
    maxBody=Math.max(maxBody,error);
    if(k>0&&events.some((v,i)=>v!==physics[k-1][i+4]))changes.push(k);
    physics.push([...measure([x,y,runner.p.x,runner.p.y]),...events]);
}
observe();
for(const [index,row] of ref.frames.entries()){
    assert(Math.abs(row[0]-1/60)<1e-7);
    app.tick(1,row[0]);
    const q=lead.q,unity=row.slice(4),rotation=[q.x,q.y,q.z,q.w];
    const dot=rotation.reduce((sum,v,i)=>sum+v*unity[i],0);
    const angle=2*Math.acos(Math.min(1,Math.abs(dot)/(Math.hypot(...rotation)*Math.hypot(...unity))))*180/Math.PI;
    const position=row.slice(1,4),actual=xyz(lead.p);
    const error=distance(position,actual);
    assert(error<1e-5&&angle<.002,'Path at '+index);
    maxPath=Math.max(maxPath,error);
    maxAngle=Math.max(maxAngle,angle);
    if(driver.step>physics.length-1)observe();
    frames.push([...measure([...position,...actual,angle]),driver.step]);
}
assert.equal(physics.length,181);
assert.deepEqual(changes,[1,14,24,39,59,84,104,124]);
assert.deepEqual(physics.at(-1).slice(4),[-1,5,1,1]);
const data=app.script('PathCreator').editorData,path=data._vertexPath;
const {points,controls,tangents,normals,times,cumulativeLengthAtEachVertex:lengths}=ref.vertices;
assert.equal(points.length,20);
assert.equal(controls.length,18);
for(const [expected,actual,basis] of [
    [points,path.localPoints,false],[controls,data._bezierPath.points,false],
    [tangents,path.localTangents,true],[normals,path.localNormals,true]]){
    assert.equal(actual.length,expected.length);
    for(const [i,p] of expected.entries()){
        const e=distance(p,xyz(actual[i]));
        if(basis)maxBasis=Math.max(maxBasis,e);
        else maxKnot=Math.max(maxKnot,e);
    }
}
for(const [values,actual] of [[lengths,path.cumulativeLengthAtEachVertex],[times,path.times]]){
    assert.equal(actual.length,values.length);
    values.forEach((v,i)=>maxLength=Math.max(maxLength,Math.abs(v-actual[i])));
}
assert(maxBasis<.0001&&maxKnot<1e-5&&maxLength<1e-5);
assert.deepEqual(app.logs,[]);
const info={unity:report.unity,packageSha256:report.sha256,scriptSha256:proof.scriptSha256,
    runner:'Unity Play Mode and exported Bridge.js at identical time steps',
    frameRate:60,frameCount:frames.length,fixedRate:50,steps:physics.length-1,changes,
    maxPath,maxBody,maxAngle,maxKnot,maxBasis,maxLength,scale,
    frameLayout:'Unity XYZ, export XYZ and angle error in degrees multiplied by scale, then integer controller step',
    physicsLayout:'Unity XY and export XY multiplied by scale, then facing, landing, crouch and release counts. Step 0 is the initial pose.'};
if(process.argv.includes('--write'))writeFileSync('Validation/courier-motion.json',JSON.stringify({...info,frames,physics})+'\n');
console.log(info);
