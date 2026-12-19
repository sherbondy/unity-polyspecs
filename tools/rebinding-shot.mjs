// This proof checks the unmodified Input System sample's gameplay path.
// Unity's sample is installed locally. The receipt contains only observations.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {requireComparison} from './simulator-receipt.mjs';
import {editorOf} from './unity-version.mjs';
import {frameSummary,readFrameLog} from '../Playground/Packages/com.polyspecs.bridge/Tools~/frame-times.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const file=name=>readFileSync(resolve(root,name));
const digest=body=>createHash('sha256').update(body).digest('hex');
const trace='Validation/Interop/RebindingShotTrace.js';
const sources=()=>Object.fromEntries([trace,'Validation/Editor/RebindingShotTrial.cs'].map(p=>[p,digest(file(p))]));

function summarize(clock,entries,hit,cleanup){
    const readings={clock,entries,source:'Simulator'};
    const skip=hit-2;
    return {full:frameSummary(readings),play:frameSummary(readings,{skip:24}),
        impact:frameSummary(readings,{skip,count:cleanup-hit+1})};
}

export function verifyShot(proof=JSON.parse(file('Validation/simulator/rebinding-shot.json'))){
    requireComparison(proof,'rebinding-shot','shot');
    assert.equal(proof.unity,editorOf());
    assert(!proof.diagnostics.includes('PS142'));
    const c=proof.comparison;
    assert.equal(c.hardware,false);
    assert.deepEqual(c.sources,sources());
    const m=c.observed;
    for(const key of ['spawn','shot','bullet','hit','pooled','burst','trails','source','peak','draws','cleanup'])
        assert(Number.isSafeInteger(m[key])&&m[key]>0,key);
    assert(m.spawn<=m.shot&&m.shot<m.bullet&&m.bullet<m.hit);
    assert.equal(m.pooled,m.hit);
    assert.equal(m.burst,50);
    assert(m.trails>=m.hit&&m.trails<m.cleanup);
    // Every one of the fifty particles needs a complete two-triangle
    // span. Keep the original workload visible after line reduction.
    assert(m.source>1000&&m.peak>=2*m.burst&&m.peak<=m.source);
    assert(m.draws>5&&m.draws<=m.cleanup-m.trails);
    assert.equal(c.clock,'ns');
    assert.equal(c.entries.length,m.cleanup+7);
    assert(c.entries.every(row=>row.length===2&&row.every(Number.isSafeInteger)&&row[0]>0&&row[1]>=0&&row[1]<=row[0]));
    for(const [key,value] of Object.entries(summarize(c.clock,c.entries,m.hit,m.cleanup)))
        assert.deepEqual(c[key],value);
    return proof;
}

export function captureShot(prints,proof,project){
    const code=readFileSync(join(project,'Assets/Bridge.js'),'utf8');
    assert(code.includes(file(trace).toString()));
    assert.equal(digest(code),proof.scriptSha256);
    const end='[PolySpecs] Shot finished',tag='[PolySpecs] Shot report ';
    const limit=prints.findIndex(s=>s.includes(end));
    assert(limit>0&&prints.filter(s=>s.includes(end)).length===1);
    const before=prints.slice(0,limit),rows=before.filter(s=>s.includes(tag));
    assert.equal(rows.length,1);
    const observed=JSON.parse(rows[0].slice(rows[0].indexOf(tag)+tag.length));
    for(const key of ['spawn','shot','bullet','hit','pooled','trails','cleanup']){
        const marks=before.filter(s=>s.includes('Shot event '+key+' '));
        assert.equal(marks.length,1);
        assert(marks[0].trim().endsWith(' '+observed[key]));
    }
    const {clock,entries}=readFrameLog(before,{simulator:true});
    proof.comparison={hardware:false,sources:sources(),observed,clock,entries,
        ...summarize(clock,entries,observed.hit,observed.cleanup)};
    verifyShot(proof);
}
