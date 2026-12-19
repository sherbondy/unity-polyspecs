// Replay Unity's own IME Input scene with synthetic keyboard callbacks.
// A bridge comparison cannot establish keyboard layout support on glasses.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {requireComparison} from './simulator-receipt.mjs';
import {editorOf} from './unity-version.mjs';
import {frameSummary,readFrameLog} from '../Playground/Packages/com.polyspecs.bridge/Tools~/frame-times.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const file=name=>readFileSync(join(root,name));
const digest=data=>createHash('sha256').update(data).digest('hex');
const trace='Validation/Interop/CompositionTrace.js';
const expected='Validation/composition.json';
const sample={
    package:'com.unity.inputsystem',version:'6.7.0',
    scene:'a3bf678ae97218146d21c21b1c2c25b58fa2d674b7ec6260b4efac6d1a6e6eb9',
    script:'0ee06889be8794c3ac946109861af6c72f742008587c0a0f14e5741215c309df',
    rebinding:'56751055f8dc9c336e29420f8fffc46355d099bd2195cc5d9cea51a14ab61ef9',
    actions:'d89c05705f250bd4d034ce6e2b98f662620e70adaab16d547c64ab19b3afa386'
};
const sources=()=>Object.fromEntries([trace,expected,
    'Validation/Editor/CompositionTrials.cs','Validation/Editor/CompositionImport.cs',
    'Validation/CompositionTests/CompositionChecks.cs','Validation/CompositionTests/CompositionTests.asmdef'
].map(n=>[n,digest(file(n))]));
function reference(){
    const run=JSON.parse(file(expected));
    assert.equal(run.unity,editorOf());
    const {frames,keys}=run;
    assert(Array.isArray(keys)&&keys.length>=100);
    const indices=keys.map(k=>k.index);
    assert.equal(new Set(indices).size,indices.length);
    assert(keys.every(k=>Number.isSafeInteger(k.index)&&k.index>0&&k.name&&k.display));
    assert.equal(frames.length,21);
    assert.deepEqual(frames.filter(f=>f.operation==='commit').map(f=>f.payload),
        ['日本','한글','café','שלום','X','🏮']);
    assert.deepEqual(frames.filter(f=>f.operation==='commit').map(f=>f.committed),
        ['日本','日本한글','日本한글café','日本한글caféשלום','','🏮']);
    assert(frames.some(f=>f.operation==='compose'&&f.payload==='にほん'&&f.composing==='にほん'&&!f.committed));
    assert(frames.some(f=>f.operation==='clear'&&!f.composing&&!f.committed&&!f.combined));
    return frames.map(({composing,committed,combined},i)=>[i,34+i*6,composing,committed,combined]);
}
const get=()=>JSON.parse(file('Validation/simulator/composition.json'));
export function verifyComposition(proof=get()){
    requireComparison(proof,'composition','composition');
    const c=proof.comparison;
    assert.equal(proof.unity,editorOf());
    assert.equal(c.hardware,false);
    assert.equal(c.input,'simulated keyboard callbacks');
    assert.deepEqual(c.sample,sample);
    assert.deepEqual(c.sources,sources());
    assert.deepEqual(c.frames,reference());
    const {frame,intervals,count,opens,writes,closes,faults}=c.run;
    assert.deepEqual(c.run,{frame,intervals,count,opens,writes,closes,faults});
    assert.equal(frame,185);
    assert.equal(intervals,frame-1);
    assert.equal(count,c.frames.length);
    assert.equal(faults,0);
    assert.equal(opens,1);
    assert.equal(closes,0);
    assert(Number.isSafeInteger(writes)&&writes>=0);
    assert.equal(c.clock,'ns');
    assert.equal(c.entries.length,intervals);
    assert(c.entries.every(e=>e.length===2&&e.every(Number.isSafeInteger)&&e[0]>0&&e[1]>=0&&e[1]<=e[0]));
    const run={source:'Simulator',clock:c.clock,entries:c.entries};
    assert.deepEqual(c.full,frameSummary(run));
    assert.deepEqual(c.play,frameSummary(run,{skip:24}));
    return proof;
}
const layoutTrace='Validation/Interop/KeyLayoutTrace.js';
function layoutHashes(){
    return Object.fromEntries([layoutTrace,expected,'Validation/Runtime/KeyLayoutProbe.cs',
        'Validation/Editor/KeyLayoutTrials.cs','Validation/CompositionTests/CompositionChecks.cs',
        'Validation/CompositionTests/CompositionTests.asmdef'
    ].map(n=>[n,digest(file(n))]));
}
export function verifyKeyLayout(proof=JSON.parse(file('Validation/simulator/keylayout.json'))){
    requireComparison(proof,'keylayout','keylayout');
    const c=proof.comparison;
    assert.equal(proof.unity,editorOf());
    assert.equal(c.hardware,false);
    assert.equal(c.input,'logical keyboard');
    assert.equal(c.package,sample.package);
    assert.equal(c.version,sample.version);
    assert.deepEqual(c.sources,layoutHashes());
    const ref=JSON.parse(file(expected));
    reference();
    assert.deepEqual(c.keys,ref.keys.map(k=>[k.index,k.name,k.display,k.path,k.shortDisplay||'',k.layout,k.byLayout]));
    assert.deepEqual(c.events,ref.events.map((v,i)=>[i+1,v.changes,v.length,v.preedit,v.commits,v.text,v.canceled]));
    assert.equal(c.events.length,3);
    assert.equal(c.events[2][5],'日本');
    assert.equal(c.events[2][6],true);
    assert.deepEqual(c.run,{frame:168,intervals:167,count:c.keys.length,faults:0});
    assert.equal(c.clock,'ns');
    assert.equal(c.entries.length,c.run.intervals);
    assert(c.entries.every(e=>e.length===2&&e.every(Number.isSafeInteger)&&e[0]>0&&e[1]>=0&&e[1]<=e[0]));
    const clock={source:'Simulator',clock:c.clock,entries:c.entries};
    assert.deepEqual(c.full,frameSummary(clock));
    assert.deepEqual(c.browse,frameSummary(clock,{count:c.keys.length}));
    return proof;
}
export function captureKeyLayout(prints,proof,project){
    const scene=JSON.parse(readFileSync(resolve(project,'../scene.json')));
    assert.deepEqual(scene.nodes.flatMap(n=>n.scripts||[]).map(b=>b.type),['KeyLayoutProbe']);
    const lab=resolve(project,'../../..');
    const lock=JSON.parse(readFileSync(join(lab,'Packages/packages-lock.json'))).dependencies;
    assert.equal(lock[sample.package].version,sample.version);
    assert.deepEqual(readFileSync(join(lab,'Builds/Captures/composition.json')),file(expected));
    assert.deepEqual(readFileSync(join(lab,'Assets/KeyLayoutProbe.cs')),file('Validation/Runtime/KeyLayoutProbe.cs'));
    const code=readFileSync(join(project,'Assets/Bridge.js'),'utf8');
    assert(code.includes(file(layoutTrace).toString()));
    assert.equal(digest(code),proof.scriptSha256);
    const end='[PolySpecs] Layout concluded';
    const through=prints.findIndex(s=>s.includes(end));
    assert(through>0&&prints.filter(s=>s.includes(end)).length===1);
    const before=prints.slice(0,through);
    function take(what){
        const prefix='[PolySpecs] Layout '+what+' ';
        const rows=before.filter(s=>s.includes(prefix));
        assert.equal(prints.filter(s=>s.includes(prefix)).length,rows.length);
        return rows.map(s=>JSON.parse(s.split(prefix).at(-1)));
    }
    const data=take('run');
    assert.equal(data.length,1);
    const keys=take('rows').flat(),events=take('callback');
    const {clock,entries}=readFrameLog(before,{simulator:true});
    const run={source:'Simulator',clock,entries};
    proof.comparison={package:sample.package,version:sample.version,hardware:false,input:'logical keyboard',
        sources:layoutHashes(),keys,events,run:data[0],clock,entries,full:frameSummary(run),
        browse:frameSummary(run,{count:keys.length})};
    verifyKeyLayout(proof);
}

export function captureComposition(prints,proof,project){
    const scene=JSON.parse(readFileSync(resolve(project,'../scene.json')));
    const type='InputSystem.Samples.IMEInput.IMEInputHandler';
    assert.equal(scene.nodes.flatMap(n=>n.scripts||[]).filter(b=>b.type===type).length,1);
    const lab=resolve(project,'../../..');
    const lock=JSON.parse(readFileSync(join(lab,'Packages/packages-lock.json'))).dependencies;
    assert.equal(lock[sample.package].version,sample.version);
    const path=join(lab,'Assets/Samples/Input System',sample.version,'IME Input');
    const ui=join(lab,'Assets/Samples/Input System',sample.version,'Rebinding UI');
    assert.equal(scene.nodes.flatMap(n=>n.scripts||[]).filter(b=>b.type==='InputSystem.Samples.RebindUI.RebindSaveLoad').length,1);
    assert.equal(digest(readFileSync(join(ui,'RebindSaveLoad.cs'))),sample.rebinding);
    assert.equal(digest(readFileSync(join(ui,'RebindUISampleActions.inputactions'))),sample.actions);
    assert.equal(digest(readFileSync(join(path,'IMEInputScene.unity'))),sample.scene);
    assert.equal(digest(readFileSync(join(path,'IMEInputHandler.cs'))),sample.script);
    assert.deepEqual(readFileSync(join(lab,'Builds/Captures/composition.json')),file(expected));
    const code=readFileSync(join(project,'Assets/Bridge.js'),'utf8');
    assert(code.includes(file(trace).toString()));
    assert.equal(digest(code),proof.scriptSha256);
    const start='[PolySpecs] Text row ',final='[PolySpecs] Text run ',end='[PolySpecs] Text concluded';
    const limit=prints.findIndex(s=>s.includes(end));
    assert(limit>0&&prints.filter(s=>s.includes(end)).length===1);
    const before=prints.slice(0,limit);
    assert.equal(prints.filter(s=>s.includes(final)).length,1);
    assert.equal(prints.filter(s=>s.includes(start)).length,21);
    const frames=before.filter(s=>s.includes(start)).map(s=>JSON.parse(s.split(start).at(-1)));
    const result=JSON.parse(before.find(s=>s.includes(final)).split(final).at(-1));
    const {clock,entries}=readFrameLog(before,{simulator:true});
    const run={source:'Simulator',clock,entries};
    proof.comparison={sample,hardware:false,input:'simulated keyboard callbacks',
        sources:sources(),frames,run:result,clock,entries,full:frameSummary(run),play:frameSummary(run,{skip:24})};
    verifyComposition(proof);
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    const r=verifyComposition(),{play,frames}=r.comparison;
    console.log('IME Input',r.packageBytes,'bytes',frames.length,'matching field triples',play.count,'intervals',
        play.fps.toFixed(3),'fps',play.frameMs.p95.toFixed(2),'ms p95');
    if(process.argv.includes('--require-rate')&&(!play.meetsRate||!play.meetsP95))process.exitCode=2;
}
