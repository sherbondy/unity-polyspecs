// Three input modes use TMP's managed keyboard processing. Only input
// callbacks are synthetic. Compare the fields before and after submission.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {requireComparison} from './simulator-receipt.mjs';
import {readManagedEntries,verifyOwners} from './managed-controls.mjs';
import {editorOf} from './unity-version.mjs';
import {frameSummary,readFrameLog} from '../Playground/Packages/com.polyspecs.bridge/Tools~/frame-times.mjs';

const scripts=['BadgeProbe','BadgeValidator'];
const trace='Validation/Interop/BadgeTrace.js';
const hash=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const sources=()=>Object.fromEntries([trace,'Validation/Interop/ManagedEntries.js','Validation/Editor/BadgeTrials.cs',
    ...scripts.map(n=>'Validation/Runtime/'+n+'.cs')].map(n=>[n,hash(n)]));
const values=['BAY','267','TEW'];
function expected(n,complete=false){
    const edits=n+1,submits=n+Number(complete);
    const text=values.map((v,i)=>i<=n?v:'');
    const log=text.map((v,i)=>{
        const id='cnw'[i];
        return !v?'':id+'+'+v+'|'+(i<submits?id+'='+v+'|'+id+'-'+v+'|':'');
    }).join('');
    return {edits,submits,ended:submits,validations:n===2?7:0,log,text,visits:6,accepted:3};
}
export function verifyBadge(proof=JSON.parse(readFileSync('Validation/simulator/badge.json','utf8'))){
    requireComparison(proof,'badge','badge');
    assert.equal(proof.unity,editorOf());
    verifyOwners(proof);
    const c=proof.comparison;
    assert.equal(c.hardware,false);
    assert.equal(c.input,'simulated keyboard callbacks');
    assert.equal(c.ugui,'2.7.0');
    assert.deepEqual(c.sources,sources());
    assert.deepEqual(c.fields,[31,76,121].map((v,i)=>[v,expected(i)]));
    const {writes}=c.result;
    assert(Number.isSafeInteger(writes)&&writes>=3);
    assert.deepEqual(c.result,{frame:180,opens:3,closes:3,writes,errors:0,...expected(2,true)});
    const {compiled,entered,calls,assembly}=proof.managed;
    assert.equal(assembly,'Unity.TextMeshPro');
    assert(Number.isSafeInteger(compiled)&&compiled>0&&compiled<=proof.methods);
    assert(Number.isSafeInteger(entered)&&entered>=Object.keys(calls).length&&entered<=compiled);
    assert.deepEqual(calls,{'TMP_InputField.Validate':12,'TMP_InputField.ActivateInputField':6,
        'TMP_InputField.LateUpdate':540});
    assert.equal(c.clock,'ns');
    assert.equal(c.intervals,179);
    assert.equal(c.entries.length,c.intervals);
    assert(c.entries.every(e=>e.length===2&&e.every(Number.isSafeInteger)&&e[0]>0&&e[1]>=0&&e[1]<=e[0]));
    const run={source:'Simulator',clock:c.clock,entries:c.entries};
    assert.deepEqual(c.full,frameSummary(run));
    assert.deepEqual(c.play,frameSummary(run,{count:135}));
    return proof;
}
export function captureBadge(prints,lines,proof,parent,report){
    const lab=resolve(parent,'../..');
    const lock=JSON.parse(readFileSync(join(lab,'Packages/packages-lock.json'))).dependencies;
    const ugui=lock['com.unity.ugui'].version,files=sources();
    for(const name of scripts)assert.equal(hash(join(lab,'Assets',name+'.cs')),files['Validation/Runtime/'+name+'.cs']);
    assert.equal(hash(join(lab,'AgentScripts/BadgeTrials.cs')),files['Validation/Editor/BadgeTrials.cs']);
    const scene=JSON.parse(readFileSync(join(parent,'scene.json')));
    const fields=scene.nodes.flatMap(n=>n.scripts||[]).filter(v=>v.type==='TMPro.TMP_InputField');
    assert.equal(fields.length,3);
    assert(scene.symbols.includes('PolySpecs.Checks.BadgeValidator.Validate'));
    const end='[PolySpecs] Badge concluded';
    const i=prints.findIndex(s=>s.includes(end));
    assert(i>0&&prints.filter(s=>s.includes(end)).length===1);
    const before=prints.slice(0,i);
    function take(what,n=1){
        const prefix='[PolySpecs] Badge '+what+' ';
        const rows=before.filter(s=>s.includes(prefix));
        assert.equal(prints.filter(s=>s.includes(prefix)).length,n);
        assert.equal(rows.length,n);
        return rows.map(s=>JSON.parse(s.split(prefix).at(-1)));
    }
    proof.managed=readManagedEntries(lines,parent,report,trace,proof);
    const {clock,entries}=readFrameLog(before,{simulator:true}),run={source:'Simulator',clock,entries};
    proof.comparison={hardware:false,input:'simulated keyboard callbacks',ugui,sources:files,
        fields:take('field',3),result:take('result')[0],intervals:take('timing')[0],
        clock,entries,full:frameSummary(run),play:frameSummary(run,{count:135})};
    verifyBadge(proof);
}
