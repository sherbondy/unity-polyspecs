// Verify the exact C# observations independently. Mixed-size lines, a cloned
// component and character bearings must survive both Unity and Simulator runs.
import {readFileSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {requireComparison} from './simulator-receipt.mjs';

const files=['Runtime/WorldTextTrial.cs','Editor/WorldTextTrials.cs','PlayMode/WorldTextChecks.cs','Interop/WorldTextTrace.js'];
const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const sources=()=>Object.fromEntries(files.map(name=>[name,hash('Validation/'+name)]));
const count=261,checks=121;
function unpack(encoded){
    const bytes=Buffer.from(encoded,'base64');
    assert.equal(bytes.length,count*4);
    assert.equal(bytes.toString('base64'),encoded);
    const values=Array.from({length:count},(_,i)=>bytes.readFloatLE(i*4));
    assert(values.every(Number.isFinite));
    return values;
}
export function verifyWorldText(proof){
    requireComparison(proof,'worldtext','worldtext');
    const q=proof.comparison;
    assert.deepEqual(q.sources,sources());
    assert.equal(q.count,count);
    assert.equal(q.checks,checks);
    assert(proof.textures>0&&!proof.diagnostics.includes('PS339'));
    assert.equal(proof.checkpoints.filter(x=>x==='World text | '+checks+' checks, '+count+' measurements PASS').length,1);
    const expected=unpack(q.reference),actual=unpack(q.simulator);
    assert(expected[3]>0&&expected[4]>0&&expected[9]>0&&expected[13]!==0);
    assert(expected[109]>expected[103]&&expected[115]!==expected[109]);
    assert(new Set(expected.slice(0,150)).size>=35);
    assert(expected.slice(-16,-12).every(v=>v>0));
    const errors=expected.map((n,i)=>Math.abs(n-actual[i]));
    const max=Math.max(...errors);
    assert(max<=.00001,'World text measurement '+errors.indexOf(max)+' differs by '+max);
    return max;
}
export function captureWorldText(lines,proof,folder){
    const lab='.work/SampleLab';
    const root=lab+'/Builds/worldtext.values';
    const ref=readFileSync(root);
    assert.equal(ref.readInt32LE(),checks);
    assert.equal(ref.length,4+count*4);
    const reference=ref.subarray(4).toString('base64');
    const xml=readFileSync('.work/nunit31/worldtext.xml','utf8');
    assert.match(xml,/<test-case [^>]*fullname="PolySpecs\.Measurements\.WorldTextChecks\.FontAndRenderer"[^>]*result="Passed"/);
    assert(xml.includes('World text checks '+checks+', measurements '+count));
    for(const [local,index] of [['Assets/RequestLab',0],['Assets/RequestTests',2]]){
        const client=join(lab,local,files[index].split('/').at(-1));
        assert.equal(hash(client),hash('Validation/'+files[index]));
        assert(statSync(client).mtimeMs<=statSync(root).mtimeMs);
    }
    const script=readFileSync(join(folder,'Assets/Bridge.js'),'utf8');
    assert(script.includes(readFileSync('Validation/'+files[3],'utf8')));
    const blocks=[];
    let offset=0;
    for(const line of lines.filter(x=>x.startsWith('World text data '))){
        const [,start,data]=/^World text data (\d+) ([a-zA-Z0-9+/=]+)$/.exec(line)||[];
        assert.equal(+start,offset);
        const raw=Buffer.from(data,'base64');
        assert.equal(raw.toString('base64'),data);
        offset+=raw.length;blocks.push(raw);
    }
    proof.comparison={sources:sources(),checks,count,reference,simulator:Buffer.concat(blocks).toString('base64')};
    verifyWorldText(proof);
}
