// Compare a trusted Arcade export with the two unmodified Unity Avatars.
// --capture requires both local signed exports. CI replays the public scene.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {play,fromProject} from './runtime.mjs';

const read=f=>readFileSync(f,'utf8');
const hash=f=>createHash('sha256').update(readFileSync(f)).digest('hex');
const json=f=>JSON.parse(read(f));
const shot=name=>json('Validation/simulator/'+name+'.json');
const capture=process.argv.includes('--capture');
const proof=shot('stride-motion'),release=shot('stride-sync');
const baseline='Validation/stride-unity.json';
const unityPath=capture?'Playground/Builds/Tests/stride-reference.json':baseline;
const reference=json(unityPath),trace='Validation/Interop/StrideTrace.js';
const scene='Examples/stride-sync/';
const commands=read(trace);
const arcade=json('Validation/arcade.json').find(row=>row.slug==='stride-sync');
const digits=x=>Number(x.toFixed(6));
const hz=[[15],[30],[60],[90],[120],[90,60,27,15,80]];
const {values,bones,sizes,drift,rate}=reference;
assert.equal(rate,60);assert.deepEqual(bones,[0,10,17,18,5,6,19,20,1,4]);
assert.equal(values.length,2*121*87);assert.equal(drift.length,8);
assert.equal(sizes.length,2);assert.ok(sizes[1]-sizes[0]>.1);
assert.ok([...values,...sizes,...drift].every(Number.isFinite));
assert.equal(arcade.sha256,release.packageSha256);
assert.equal(arcade.scriptSha256,release.scriptSha256);
assert.equal(release.unity,proof.unity);
assert.ok(release.signatureVerified&&proof.signatureVerified);
const strideReference=[0,1].map(i=>Array.from({length:61},(_,j)=>
    [0,17,45,52].flatMap(k=>values.slice((121*i+j)*87+k,(121*i+j)*87+k+3))).flat());
const rowPattern=/Stride Sync \| (\d+) root, hip and foot positions vs Unity, peak ([\d.eE+-]+) m PASS$/;
const end='two Avatars, one clip, cancel, pinch, poke, finish and reset PASS';
function observed(lines){
    const match=lines.map(x=>rowPattern.exec(x)).find(Boolean);
    assert.ok(match&&lines.some(x=>x.endsWith(end)),'Incomplete race');
    const positions=Number(match[1]),errorMm=Number(match[2])*1000;
    assert.ok(positions>=800&&errorMm>=0&&errorMm<1);
    return {positions,errorMm:digits(errorMm)};
}
function local(dir,report){
    assert.equal(hash(join(dir,'PolySpecs.spk')),report.packageSha256);
    assert.equal(hash(join(dir,'Project/Assets/Bridge.js')),report.scriptSha256);
    for(const file of ['scene.json','methods.js'])assert.equal(hash(dir+'/'+file),hash(scene+file));
    return ()=>fromProject(join(dir,'Project'));
}
const xyz=p=>[p.x,p.y,p.z],quat=p=>[...xyz(p),p.w];
const distance=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
function degrees(a,b){
    // Opposite quaternion signs represent the same rotation.
    const d=Math.min(distance(a,b),distance(a,b.map(x=>-x)));
    return 4*Math.asin(Math.min(1,d/2))*180/Math.PI;
}
function compare(open){
    const {state:s,tick,doc,script}=open();
    const {rigs,clips}=doc.humanoid;
    assert.equal(clips.length,1);assert.equal(rigs.length,2);
    assert.deepEqual(Array.from(rigs,r=>Math.fround(r.scale)),sizes.map(Math.fround));
    assert.deepEqual(Object.keys(clips[0]),['0','1']);
    const game=script('StrideSync');
    tick(2);
    assert.equal(game.mint.human.index,0);assert.equal(game.amber.human.index,1);
    const call=(a,k,...args)=>s.animation.call('Animator',k,a,args);
    return [game.mint,game.amber].map((a,n)=>{
        assert.equal(a.asset.clips.length,1);
        assert.ok(a.asset.clips[0].humanMotion&&a.asset.clips[0].isLooping);
        assert.equal(Math.fround(call(a,'get_humanScale')),Math.fround(sizes[n]));
        const peak={},plants=[0,0,0,0];
        let stationary,firstX,lastX;
        a.speed=1;
        for(let i=0;i<=120;i++){
            s.animation.update(a,i===0?0:1/rate);
            let cursor=87*(121*n+i);
            function measure(metric,data){
                const ref=values.slice(cursor,cursor+data.length);cursor+=data.length;
                const err=data.length===4?degrees(data,ref):distance(data,ref)*1000;
                assert.ok(Number.isFinite(err)&&err<1,metric+' at '+n+'/'+i+' = '+err);
                peak[metric]=Math.max(peak[metric]||0,err);
            }
            const root=s.world(a.$node);
            if(i===0)firstX=root.p.x;
            lastX=root.p.x;
            measure('rootMm',xyz(root.p));measure('rootDeg',quat(root.q));
            measure('deltaMm',xyz(a.deltaPosition));measure('deltaDeg',quat(a.deltaRotation));
            measure('velocityMmPerS',xyz(a.velocity));
            for(const bone of bones){
                const joint=s.world(call(a,'GetBoneTransform',bone).$node);
                measure('jointMm',xyz(joint.p));measure('jointDeg',quat(joint.q));
                if(i<120&&bone===(i%60<30?5:6)){
                    const phase=Math.floor(i/30);
                    if(i%30===0)stationary=xyz(joint.p);
                    plants[phase]=Math.max(plants[phase],1000*distance(stationary,xyz(joint.p)));
                }
            }
            assert.equal(cursor,87*(121*n+i+1));
        }
        const unityPlants=drift.slice(4*n,4*n+4).map(x=>x*1000);
        assert.ok(Math.max(...plants,...unityPlants)<1);
        assert.ok(lastX-firstX>.25);
        return {avatar:rigs[n].name,humanScale:sizes[n],frames:121,travelMm:digits((lastX-firstX)*1000),
            peak:Object.fromEntries(Object.entries(peak).map(([k,v])=>[k,digits(v)])),
            unityPlantMm:unityPlants.map(digits),bridgePlantMm:plants.map(digits)};
    });
}
function replay(open,schedule){
    const {state:s,tick}=open();
    const log=[];
    const before=runInNewContext(commands+'\npolyExtension.beforeTick',{strideReference,print:t=>log.push(t)},
        {contextCodeGeneration:{strings:false,wasm:false}});
    let frames=0;
    while(!log.length&&frames<3200){
        before(s,x=>s.spatial.update(x));tick(1,1/schedule[frames%schedule.length]);frames++;
    }
    return {hz:schedule,frames,...observed(log)};
}
const inspect=open=>({rigs:compare(open),replays:hz.map(schedule=>replay(open,schedule))});
const measured=inspect(()=>play('stride-sync'));
if(capture){
    const latest=name=>read('Playground/Builds/latest-'+name+'.txt').trim();
    const folder=latest('stride-proof');
    assert.ok(read(join(folder,'Project/Assets/Bridge.js')).includes(commands.trim()));
    for(const open of [local(folder,proof),local(join(latest('arcade'),'stride-sync'),release)])
        assert.deepEqual(inspect(open),measured);
}
const summary=r=>({scriptSha256:r.scriptSha256,packageSha256:r.packageSha256});
const report={unity:proof.unity,referenceSha256:hash(unityPath),traceSha256:hash(trace),
    sceneSha256:hash(scene+'scene.json'),methodsSha256:hash(scene+'methods.js'),
    sample:summary(release),simulator:{...summary(proof),...observed(proof.checkpoints)},
    rate,bones,clips:1,...measured};
if(capture){
    writeFileSync(baseline,read(unityPath));
    writeFileSync('Validation/stride.json',JSON.stringify(report,null,2)+'\n');
}else assert.deepEqual(report,json('Validation/stride.json'));
console.log('Stride Sync',report.rigs.map(x=>x.avatar+' '+x.peak.jointMm+' mm'),report.replays.length+' schedules');
