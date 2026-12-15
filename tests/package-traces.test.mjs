import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,readdirSync} from 'node:fs';
import {compareTrace} from '../tools/package-traces.mjs';
import {verifyProject,compareWorld} from '../tools/project-traces.mjs';
import {compareSurfaces,referenceSurface,verifySurfaces} from '../tools/surface-traces.mjs';
import {verifyAvatar} from '../tools/avatar-traces.mjs';
import {verifyMuscles} from '../tools/muscle-traces.mjs';
import {catalog,survey} from '../tools/package-survey.mjs';
import {projectPrints} from '../tools/preview-lines.mjs';
const proof=label=>JSON.parse(readFileSync('Validation/simulator/'+label+'.json'));
const keys=['async','timeline','numbers','reach','letter'];
function corrupt(data,inspect,mutations){
    for(const mutate of mutations){
        const row=structuredClone(data);
        mutate(row);
        assert.throws(()=>inspect(row),undefined,String(mutate));
    }
}
const baseMutations=[
    q=>q.label+='-other',q=>q.runner='Unity',q=>q.mode='Live',q=>q.errors=1,q=>q.warningCount=1,
    q=>q.packageId+='-other',q=>q.packageBytes=25_000_001,q=>q.signatureVerified=false,q=>q.packageBytes=true,
    q=>q.scriptSha256='0'.repeat(64),q=>q.packageSha256='bad',q=>q.methods--,q=>q.scripts=0,
    q=>q.checkpoints=q.checkpoints.filter(l=>!l.startsWith('60 frames')),q=>q.checkpoints.push('FAIL')
];

test('game assemblies use public Unity and managed contracts, with vendor namespaces confined to validation',()=>{
    const base='Playground/Packages/com.polyspecs.bridge/';
    for(const path of ['Editor','Runtime~']){
        for(const name of readdirSync(base+path,{recursive:true})){
            if(!/\.(cs|js|json)$/.test(name))continue;
            const source=readFileSync(base+path+'/'+name,'utf8');
            assert(!/\b(?:Cysharp\.Threading|UniTask|DG\.Tweening|DOTween|RootMotion\.FinalIK|DamageNumbersPro)\b/.test(source),name);
        }
    }
});

test('five focused clients have independent player methods and numeric observations',()=>{
    const packages=new Set();
    for(const id of keys){
        const client=proof('pkg-'+id);
        const check=q=>compareTrace(id,q);
        const measured=check(client);
        assert.deepEqual(measured,client.comparison.metrics);
        packages.add(client.packageSha256);
        corrupt(client,check,[...baseMutations,
            q=>q.comparison.dependencyMethods=0,q=>q.comparison.owner='StandIn',
            q=>q.comparison.checks--,q=>q.comparison.clientSha256='changed',
            q=>q.comparison.playMode=q.comparison.playMode.slice(4),
            q=>q.comparison.simulator=q.comparison.simulator.slice(4),
            q=>{const b=Buffer.from(q.comparison.simulator,'base64');b.writeFloatLE(1e9,0);q.comparison.simulator=b.toString('base64')},
            q=>{const b=Buffer.from(q.comparison.playMode,'base64');b.writeFloatLE(NaN,0);q.comparison.playMode=b.toString('base64')}
        ]);
    }
    assert.equal(packages.size,keys.length);
});
test('pose thresholds cover all five frames, detect omitted objects and treat opposite quaternion signs as one rotation',()=>{
    const project=proof('source-ccd');
    assert.deepEqual(verifyProject(project),{transforms:true,geometry:null});
    corrupt(project,verifyProject,[...baseMutations,q=>q.playback.timeline.shift(),q=>q.playback.timeline[0].withinTolerance--,
        q=>q.playback.sourceSha256='bad',q=>q.playback.timeline[2].sha256='0'.repeat(64),
        q=>q.playback.geometry=true,q=>q.playback.maxScale+=.0001,q=>q.playback.frames=59,q=>q.diagnostics.push('PS146')]);
    const sample=(id,x=0,w=1)=>({id,pose:[x,0,0,0,0,0,w,1,1,1]});
    const a=[sample(1),sample(2),sample(3),sample(4),sample(4)];
    const b=[sample(1,0,-1),sample(2,.0011),sample(4),sample(5)];
    const {summary:v}=compareWorld(a,b);
    assert.deepEqual([v.compared,v.withinTolerance,v.unmatchedUnity,v.unmatchedLens],[2,1,3,2]);
    assert.throws(()=>compareWorld(a,[sample(1,0,0)]));
});

test('every submitted vertex, UV, packed color and triangle participates in the surface comparison',()=>{
    const raw=Buffer.alloc(24*3+12);
    raw.writeFloatLE(.25,24);raw.writeFloatLE(.75,48+4);
    for(let j=0;j<3;j++){
        raw.writeFloatLE(j/2,24*j+12);
        raw.writeInt32LE(-1,24*j+20);
        raw.writeUInt32LE(j,72+4*j);
    }
    const row={id:141,kind:'canvas',vertices:3,indices:3,bytes:raw.toString('base64')};
    const lines=v=>['Surface checkpoint 1','Surface data 1 141 canvas '+JSON.stringify(v)];
    const receipt=referenceSurface(row);
    const run=bytes=>compareSurfaces([{...row,bytes:bytes.toString('base64')}],lines(receipt),1);
    assert(verifySurfaces(run(raw)));
    for(const [key,offset] of Object.entries({position:0,uv:12,color:20,topology:72})){
        const changed=Buffer.from(raw);
        if(key==='topology')changed.writeUInt32LE(2,offset);
        else if(key==='color')changed[offset]^=1;
        else changed.writeFloatLE(.25,offset);
        const result=run(changed);
        assert.equal(verifySurfaces(result),false);
        assert.equal(result.matches[key],0);
        assert.equal(Object.values(result.matches).filter(x=>x===1).length,3);
    }
    assert.equal(verifySurfaces(compareSurfaces([row],['Surface checkpoint 1'],1)),false);
    assert.throws(()=>compareSurfaces([row],[],1));
    assert.throws(()=>compareSurfaces([row,row],lines(receipt),1));
    assert.throws(()=>run(raw.subarray(0,-1)));
    raw.writeFloatLE(Infinity);assert.throws(()=>run(raw));
});

test('truncated previews can only recover the MCP-selected Simulator run and its single completion marker',()=>{
    const lines=['ready | 2 objects','1','2','done'].map(x=>'[Simulator 7] [Bridge.js:20] [PolySpecs] '+x);
    const result={prints:lines.slice(0,2).map(x=>'I 01:33:12.541 '+x),status:'success',untilTextSeen:true,
        printsCapped:true,byteOffset:500,newBytes:2048};
    const read=q=>projectPrints(q,'done',(_,id)=>{assert.equal(id,'7');return lines});
    assert.deepEqual(read(result),lines);
    corrupt(result,read,[q=>q.rotated=true,q=>q.errorsCapped=true,q=>q.untilTextSeen=false,q=>q.newBytes=8e6,
        q=>q.prints[1]=q.prints[1].replace('Simulator 7','Simulator 8')]);
    for(const tail of [[],['unexpected error'],[lines[3],lines[3]],[lines[3].replace('Simulator 7','Simulator 3')]])
        assert.throws(()=>projectPrints(result,'done',()=>[...lines.slice(0,3),...tail]));
});

test('avatar reach, whole-body output and inverse muscle channels remain separate measurements',()=>{
    for(const rig of ['pilot','dummy','teddy']){
        const a=proof('avatar-'+rig),m=proof('muscle-'+rig);
        verifyAvatar(a);verifyMuscles(m);
        corrupt(a,verifyAvatar,[...baseMutations,q=>q.avatar.client='',q=>q.avatar.stats.allBones.within=-1,
            q=>q.avatar.stats.input.tested++,q=>q.avatar.stats.endpoints.degrees=NaN]);
        corrupt(m,verifyMuscles,[...baseMutations,q=>q.muscles.frames--,q=>q.muscles.checks++,
            q=>q.muscles.metrics.channels.within=-1,q=>q.muscles.metrics.bones.position=Infinity]);
    }
});

test('the measured catalog keeps compile blockers and motion or geometry drift in its denominator',()=>{
    const data=survey();
    assert.deepEqual(data,JSON.parse(readFileSync('Validation/package-survey.json')));
    assert.equal(data.totals.total,catalog().length);
    assert.equal(data.totals.total,84);
    assert.equal(data.totals.ran+data.totals.blocked,84);
    assert.equal(data.totals.matched,data.rows.filter(x=>!x.blocked&&x.motionMatched&&x.meshesMatched!==false).length);
    assert.equal(data.totals.percent,Math.round(data.totals.matched*1000/84)/10);
    assert.equal(data.totals.clients,5);
    assert.equal(data.totals.observations,4680);
    execFileSync('python3',['-B','tools/api-audit.py']);
    execFileSync('python3',['-B','tools/http-evidence.py']);
});
