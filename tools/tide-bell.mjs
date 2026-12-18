// Validate consecutive games from the actual practice scene in the Arcade package.
// Keep frame measurements distinct from the functional test and from hardware.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {requireSimulation} from './simulator-receipt.mjs';
import {editorOf} from './unity-version.mjs';
import {frameSummary,readFrameLog} from '../Playground/Packages/com.polyspecs.bridge/Tools~/frame-times.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const read=p=>readFileSync(join(root,p));
const sha=b=>createHash('sha256').update(b).digest('hex');
const script='Validation/Interop/TideBellTrace.js';
const folder='Playground/Packages/com.polyspecs.samples/Samples~/TideBell/';
const files=['Helm.cs','BellCourse.cs','TideBell.cs','TideBellBuilder.cs','TableAnchor.cs','PolySpecs.Arcade.TideBell.asmdef'];
const sources=()=>Object.fromEntries([script,...files.map(name=>folder+name)].map(k=>[k,sha(read(k))]));
const get=(label='tide-bell')=>JSON.parse(read('Validation/simulator/'+label+'.json'));
const packageNames=['com.polyspecs.bridge','com.polyspecs.xr','com.polyspecs.samples'];
export function verifyTideBell(proof=get(),label='tide-bell'){
    assert(['tide-bell','tide-import'].includes(label));
    requireSimulation(proof,label,'dev.polyspecs.samples.tidebell.practice');
    assert.equal(proof.unity,editorOf());
    assert.equal(proof.scripts,2);
    const c=proof.comparison;
    assert.equal(c.hardware,false);
    assert.deepEqual(c.sources,sources());
    const {version,foundation,source,archives}=c.install;
    assert.match(version,/^\d+\.\d+\.\d+$/);
    assert.equal(foundation,'6.7.1');
    if(label==='tide-import'){
        assert.equal(source,'local-tarball');
        assert.deepEqual(Object.keys(archives),packageNames);
        for(const id of packageNames)assert.match(archives[id],/^[0-9a-f]{64}$/);
    }else{
        assert.equal(source,'embedded');
        assert.equal(archives,undefined);
    }
    const r=c.replay;
    assert.deepEqual(Object.keys(r).sort(),['arrivals','faults','finished','frame','intervals','presses','rounds','wins']);
    assert.equal(r.finished,1);
    assert.equal(r.faults,0);
    assert.equal(r.rounds,2);
    assert.equal(r.arrivals.length,6);
    assert.equal(r.presses.length,7);
    assert.deepEqual(r.wins,[r.arrivals[2],r.arrivals[5]]);
    let prev=0;
    for(let i=0;i<7;i++){
        const [frame,slot]=r.presses[i];
        assert.deepEqual(r.presses[i],[frame,i%2+1]);
        assert(Number.isInteger(frame));
        assert.equal(frame,i===0?37:prev+(i===3?29:11));
        const arrival=i===3?frame+8:r.arrivals[i>3?i-1:i];
        assert(Number.isInteger(arrival)&&arrival>=frame+8&&arrival<=frame+175);
        prev=arrival;
    }
    assert.equal(r.frame,Math.max(245,prev+30));
    assert.equal(r.intervals,r.frame-1);
    assert.equal(c.entries.length,r.intervals);
    assert.equal(c.clock,'ns');
    assert(c.entries.every(e=>e.length===2&&e.every(Number.isSafeInteger)&&e[0]>0&&e[1]>=0&&e[1]<=e[0]));
    const run={source:'Simulator',clock:c.clock,entries:c.entries};
    assert.deepEqual(c.full,frameSummary(run));
    assert.deepEqual(c.play,frameSummary(run,{skip:24}));
    return proof;
}
export function verifyImportedTide(proof=get('tide-import')){
    return verifyTideBell(proof,'tide-import');
}
export function captureTideBell(prints,proof,project){
    const scene=JSON.parse(readFileSync(resolve(project,'../scene.json')));
    assert(!scene.ar);
    assert.deepEqual(scene.nodes.flatMap(n=>(n.scripts||[]).map(s=>s.type)).sort(),
        ['PolySpecs.Arcade.TideBell.BellCourse','PolySpecs.Arcade.TideBell.TideBell']);
    const code=readFileSync(join(project,'Assets/Bridge.js'),'utf8');
    assert(code.includes(read(script).toString()));
    assert.equal(sha(code),proof.scriptSha256);
    const version=JSON.parse(read('Playground/Packages/com.polyspecs.samples/package.json')).version;
    assert.match(version,/^\d+\.\d+\.\d+$/);
    for(const file of files){
        const actual=readFileSync(resolve(project,'../../../../Assets/Samples/PolySpecs Arcade',version,'Tide Bell',file));
        assert.equal(sha(actual),sha(read(folder+file)),file);
    }
    const start='[PolySpecs] Harbor report ',end='[PolySpecs] Harbor concluded';
    const through=prints.findIndex(s=>s.includes(end));
    assert(through>0&&prints.filter(s=>s.includes(end)).length===1);
    assert.equal(prints.filter(s=>s.includes(start)).length,1);
    const before=prints.slice(0,through);
    const replay=JSON.parse(before.find(s=>s.includes(start)).split(start).at(-1));
    const {clock,entries}=readFrameLog(before,{simulator:true});
    const run={source:'Simulator',clock,entries};
    proof.comparison={sources:sources(),hardware:false,replay,clock,entries,full:frameSummary(run),play:frameSummary(run,{skip:24})};
    const packages=resolve(project,'../../../../Packages');
    const lock=JSON.parse(readFileSync(join(packages,'packages-lock.json'))).dependencies;
    const install=proof.comparison.install={version,foundation:lock['com.unity.xr.arfoundation'].version};
    if(proof.label==='tide-import'){
        install.source='local-tarball';
        const archives=install.archives={};
        for(const id of packageNames){
            const file=id+'-'+version+'.tgz',archive=resolve(root,'Builds/Unity',file);
            assert.equal(lock[id].source,'local-tarball');
            assert.equal(lock[id].version,'file:'+archive);
            archives[id]=sha(readFileSync(archive));
        }
    }else{
        install.source='embedded';
        for(const id of packageNames){
            assert.equal(lock[id].source,'embedded');
            assert.equal(lock[id].version,'file:'+id);
            const meta=readFileSync(join(packages,id,'package.json'));
            assert.deepEqual(meta,read('Playground/Packages/'+id+'/package.json'));
            assert.equal(JSON.parse(meta).version,version);
        }
    }
    verifyTideBell(proof,proof.label);
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    const r=process.argv.includes('--imported')?verifyImportedTide():verifyTideBell(),{play,replay}=r.comparison;
    console.log('Tide Bell',r.packageBytes,'bytes',replay.rounds,'rounds',play.count,'intervals',
        play.fps.toFixed(3),'fps',play.frameMs.p95.toFixed(2),'ms p95');
    if(process.argv.includes('--require-rate')&&(!play.meetsRate||!play.meetsP95))process.exitCode=2;
}
