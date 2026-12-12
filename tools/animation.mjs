// Compare the same C# calls and graph, using the signed build's project source.
import {readFileSync,writeFileSync} from 'node:fs';
import {fromProject,play,polyMath} from './runtime.mjs';
import assert from 'node:assert/strict';
const path=readFileSync('Playground/Builds/latest-animation.txt','utf8').trim();
const current=process.argv.includes('--current-runtime');
const {state,script,tick,messages}=current?play(path):fromProject(path+'/Project');
const driver=script('AnimationProbe');
const reference=JSON.parse(readFileSync(path+'/unity.json'));
const report=JSON.parse(readFileSync(path+'/report.json'));
const {ar}=polyMath();
function angle(a,b){
    const dot=a.reduce((sum,x,i)=>sum+x*b[i],0);
    return 360/Math.PI*Math.acos(Math.min(1,Math.abs(dot)/(Math.hypot(...a)*Math.hypot(...b))));
}
const rows=[];
let maxAngle=0,maxPosition=0,maxPhase=0;
for(const r of reference){
    tick();
    const marker=driver.indicator.$node;
    const get=m=>state.call('Animator',m,driver.animator,[0]);
    const now=get('GetCurrentAnimatorStateInfo'),next=get('GetNextAnimatorStateInfo');
    const rot=angle(ar(marker.q),r.q);
    const p=Math.abs(marker.p.y-r.y);
    const phase=Math.max(Math.abs(now.normalizedTime-r.t),Math.abs((next.normalizedTime||0)-r.n));
    if(!Number.isFinite(phase+p+rot))throw Error('Invalid transform');
    if(now.shortNameHash!==r.state||(next.shortNameHash||0)!==r.next||!!get('IsInTransition')!==r.blending)
        rows.push(r.i);
    maxAngle=Math.max(maxAngle,rot);maxPosition=Math.max(maxPosition,p);maxPhase=Math.max(maxPhase,phase);
    if(process.argv.includes('--verbose')&&(rot>.025||p>.0001||phase>.00001))
        console.log(r.i,rot.toFixed(5),p.toFixed(6),phase.toFixed(6));
}
const result={unity:report.unity,sha256:report.sha256,frames:reference.length,blendFrames:reference.filter(f=>f.blending).length,
    stateMismatches:rows.length,maxPosition,maxAngleDegrees:maxAngle,maxPhase,marker:messages[0]?.[1]};
console.log(result);
assert.equal(reference.length,200);
assert.deepEqual(rows,[]);
assert.ok(maxPosition<.0001);
assert.ok(maxAngle<.05);
assert.ok(maxPhase<.00001);
assert.deepEqual(messages,[['check.animation','PASS']]);
assert.ok(report.accepted&&report.signatureVerified);
if(process.argv.includes('--write')){
    assert.ok(!current);
    writeFileSync('Validation/animation.json',JSON.stringify(result,null,2)+'\n');
}
