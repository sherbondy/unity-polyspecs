// Compare the emitted project against our own Unity recording. The public data
// contains only timings and geometry for three synthetic points and a sphere.
// Keep upstream scripts, generated programs and the private SPK in SampleLab.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {fromProject} from './runtime.mjs';

const lab='.work/SampleLab/Builds';
const base=readFileSync(join(lab,'latest-path.txt'),'utf8').trim();
const json=file=>JSON.parse(readFileSync(join(base,file),'utf8'));
const ref=json('reference.json'),report=json('report.json');
const sha=file=>createHash('sha256').update(readFileSync(join(base,file))).digest('hex');
assert(report.accepted&&report.signatureVerified&&report.packageBytes<=25_000_000);
assert.equal(sha('PolySpecs.spk'),report.sha256);
const proof=JSON.parse(readFileSync('Validation/simulator/path.json','utf8'));
assert.equal(proof.packageSha256,report.sha256);
assert.equal(proof.scriptSha256,sha('Project/Assets/Bridge.js'));
assert(!proof.errors&&proof.checkpoints.some(v=>v.includes('3 job-driven particles')&&v.endsWith(' PASS')));
const {tick,state:s,logs}=fromProject(join(base,'Project'));
const {positions,steps,motes}=ref;
assert.equal(steps.length,128);
assert.equal(ref.path.length,256);
assert.equal(motes.length,steps.length*3);
const frames=[];
const point=v=>[v.x,v.y,v.z];
function distance(a,b){return Math.hypot(...a.map((v,i)=>v-b[i]))}
let maxFollower=0,maxParticle=0,maxVelocity=0;
for(const [i,time] of steps.entries()){
    assert(Math.abs(time-1/60)<.00001);
    tick(1,time);
    const lead=point(s.find('Follower').p);
    const emitter=s.find('Path particles');
    assert.equal(emitter.fx.items.length,3);
    assert(emitter.scripts.some(a=>a.$type.endsWith('.VfxFollowPathRelay')));
    const d=distance(lead,positions[i]);
    assert(d<.00001);
    maxFollower=Math.max(maxFollower,d);
    const row=[positions[i],lead];
    for(let j=0;j<3;j++){
        const p=emitter.fx.items[j],match=motes[3*i+j];
        assert.equal(p.seed,match[0]);
        assert.equal(p.customData1.w,1);
        const pos=point(p.p),vel=point(p.velocity);
        const a=distance(pos,match.slice(2,5)),b=distance(vel,match.slice(5,8));
        assert(a<.00001&&b<.0002);
        maxParticle=Math.max(maxParticle,a);
        maxVelocity=Math.max(maxVelocity,b);
        row.push(match.slice(2,5),pos);
    }
    frames.push(row.map(p=>p.map(x=>Math.round(x*1e8))));
}
assert.deepEqual(logs,[]);
const record={unity:report.unity,packageSha256:report.sha256,scriptSha256:proof.scriptSha256,
    runner:'Unity Play Mode and exported Bridge.js at identical time steps',
    frameRate:60,frameCount:frames.length,particles:3,maxFollower,maxParticle,maxVelocity,
    scale:1e8,layout:'Alternating Unity and export XYZ positions, follower first then particles 15, 16 and 17',frames};
if(process.argv.includes('--write'))writeFileSync('Validation/path-motion.json',JSON.stringify(record)+'\n');
const {frames:_,...summary}=record;
console.log(summary);
