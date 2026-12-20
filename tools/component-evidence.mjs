// Shared receipt for C# clients that sample the same data in Unity Play
// Mode and in the Lens Studio Simulator. Keep every measurement in order.
import {readFileSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {requireComparison} from './simulator-receipt.mjs';

const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
export function componentEvidence({name,id,probe=name,label=id,application=label,test,count,checks,validate,tolerance=.0001,assets=[],captureClock=false,localBuild=false,clientDir='CanvasLab',testsDir='CanvasTests',assetDirs=[]}){
    // When the client is an upstream scene, its own files stay in
    // the local licensed project. Pin their identities in its verifier.
    const files=[clientDir===null?null:'Runtime/'+name+'Trial.cs','Editor/'+probe+'Trials.cs',
        'PlayMode/'+name+'Checks.cs','Interop/'+probe+'Trace.js',...assets];
    const sources=()=>Object.fromEntries(files.filter(Boolean).map(file=>[file,hash('Validation/'+file)]));
    function unpack(encoded){
        const bytes=Buffer.from(encoded,'base64');
        assert.equal(bytes.length,count*4);
        assert.equal(bytes.toString('base64'),encoded);
        const values=Array.from({length:count},(_,i)=>bytes.readFloatLE(i*4));
        assert(values.every(Number.isFinite));
        return values;
    }
    function verify(proof){
        requireComparison(proof,label,application);
        const q=proof.comparison;
        assert.deepEqual(q.sources,sources());
        assert.equal(q.count,count);
        assert.equal(q.checks,checks);
        assert.equal(proof.checkpoints.filter(x=>x===name+' | '+checks+' checks, '+count+' measurements PASS').length,1);
        const expected=unpack(q.reference),actual=unpack(q.simulator);
        validate(expected,actual,proof,count);
        const errors=expected.map((n,i)=>Math.abs(n-actual[i]));
        const max=Math.max(...errors);
        assert(max<=tolerance,name+' measurement '+errors.indexOf(max)+' differs by '+max);
        return max;
    }
    function capture(lines,proof,folder){
        const lab=localBuild?join(folder,'../../..'):'.work/SampleLab';
        const root=join(lab,'Builds',id+'.values');
        const ref=readFileSync(root);
        assert.equal(ref.readInt32LE(),checks);
        assert.equal(ref.length,4+count*4);
        const reference=ref.subarray(4).toString('base64');
        const xml=readFileSync('.work/nunit31/'+id+'.xml','utf8');
        const full='PolySpecs.Measurements.'+name+'Checks.'+test;
        const runs=xml.match(/<test-case [^>]*>/g)||[];
        const selected=runs.filter(r=>r.includes('fullname="'+full+'"'));
        assert.equal(selected.length,1);
        assert(selected[0].includes('result="Passed"'));
        assert(xml.includes(name+' checks '+checks+', measurements '+count));
        for(const [local,index] of [[clientDir,0],[testsDir,2],...assets.map((_,i)=>[assetDirs[i]||clientDir,4+i])]){
            if(index===0&&clientDir===null)continue;
            const client=join(lab,'Assets',local,files[index].split('/').at(-1));
            assert.equal(hash(client),hash('Validation/'+files[index]));
            assert(statSync(client).mtimeMs<=statSync(root).mtimeMs);
        }
        const script=readFileSync(join(folder,'Assets/Bridge.js'),'utf8');
        assert(script.includes(readFileSync('Validation/'+files[3],'utf8')));
        const blocks=[],prefix=name+' data ';
        let offset=0;
        for(const line of lines.filter(x=>x.startsWith(prefix))){
            const [,start,data]=/^(\d+) ([a-zA-Z0-9+/=]+)$/.exec(line.slice(prefix.length))||[];
            assert.equal(+start,offset);
            const raw=Buffer.from(data,'base64');
            assert.equal(raw.toString('base64'),data);
            offset+=raw.length;blocks.push(raw);
        }
        proof.comparison={sources:sources(),checks,count,reference,simulator:Buffer.concat(blocks).toString('base64')};
        if(captureClock){
            const match=/const polyStartTimes=(\[[0-9.,eE+\-]+\]);/.exec(script);
            assert(match,'Missing playback clock');
            proof.comparison.clock=JSON.parse(match[1]);
            assert.deepEqual(proof.comparison.clock,JSON.parse(readFileSync(lab+'/Builds/'+id+'.clock')));
        }
        verify(proof);
    }
    return {capture,verify};
}
