import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {polyMath,polyHandPose} from './runtime.mjs';
const M=polyMath(),solve=polyHandPose(M);
const rows=JSON.parse(readFileSync('Playground/Library/SimulatedHands.json'));
const estimated=[1,6,11,16,21].reduce((m,b)=>m|(1<<b),0);
let maxMm=0,maxDegrees=0;
for(const {slot,units,joints} of rows){
    const p=joints.map((a,i)=>estimated&(1<<i)?null:M.v(...a));
    const f=solve(slot,p);
    assert.equal(f.mask,67108863);assert.equal(f.estimated,estimated);
    for(let i=0;i<26;i++){
        const q=M.qnorm(M.vec(joints[i].slice(3)));
        const angle=M.quat('Angle',null,[q,M.qnorm(f.rotations[i])]);
        maxDegrees=Math.max(maxDegrees,angle);
        maxMm=Math.max(maxMm,M.len(M.sub(p[i],M.v(...joints[i])))*1000/units);
    }
}
const summary={reference:'HandSimulation.Submit (Unity) and polyHandPose (Lens runtime)',frames:rows.length,
    poses:rows.length*26,maxMm,maxDegrees};
console.log(summary);
assert.equal(rows.length,128);assert(maxMm<.01);assert(maxDegrees<.03);
if(process.argv.includes('--write'))writeFileSync('Validation/hand-simulation.json',JSON.stringify(summary,null,2)+'\n');
