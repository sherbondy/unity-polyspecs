import {readFileSync,statSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {requireComparison} from './simulator-receipt.mjs';
import {verifyUsage} from './usage-evidence.mjs';

const hash=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const files=['Runtime/ExceptionTrial.cs','Runtime/ExceptionCases.cs','Editor/ExceptionTrials.cs',
    'PlayMode/ExceptionChecks.cs','Interop/ExceptionTrace.js','Metadata/ExceptionReference.cs',
    'Metadata/ExceptionReference.csproj'];
const sources=()=>Object.fromEntries(files.map(file=>[file,hash('Validation/'+file)]));

// The two runtimes differ when a predicate calls a second filtered catch
// that rethrows. Keep both outcomes explicit. An ordinary handler, cleanup
// order, replacement exception or cancellation difference fails verification.
const prefix=[
    12,1,1,14,1,1,11,13,15,3,1,19,
    12,1,1,14,1,1,11,13,18,3,1,19,
    12,1,1,14,1,1,11,16,2,0,13,17,3,19,
    101,0,1,102,0,1,103,104,1,2
];
const predicate={
    dotnet:[20,21,22,23,1,1,11,24,42,26,2,1,25,27,4,1],
    mono:[20,21,26,1,0,22,25,27,4,0]
};
const suffix=[
    11,31,32,33,45,0,1,41,42,0,0,43,44,46,5,1,
    50,0,1,51,0,1,52,0,1,53,0,1,70,71,72,63,73,74,75,5,
    80,0,1,84,86,81,1,1,85,86,87,82,2,1,84,86,83,3,1,85,86,87,
    91,92,93,93,94
];
const trace=path=>[...prefix,...predicate[path],...suffix];
export function verifyException(proof){
    requireComparison(proof,'exception','exception');
    verifyUsage(proof);
    const q=proof.comparison;
    assert.deepEqual(q.sources,sources());
    assert.deepEqual(q.dotnet,trace('dotnet'));
    assert.deepEqual(q.simulator,q.dotnet);
    const mono=q.playMode.length===q.dotnet.length?'dotnet':'mono';
    assert.deepEqual(q.playMode,trace(mono));
    assert.equal(q.matchesDotnet,true);
    assert.equal(q.matchesPlayMode,mono==='dotnet');
    assert.equal(proof.checkpoints.filter(x=>x==='Unwind | '+q.simulator.length+' markers sampled').length,1);
    const differences=mono==='dotnet'?[]:['throwing predicate with nested rethrow'];
    assert.deepEqual(q.differences,differences);
    return differences;
}
function dotnet(){
    const dir=mkdtempSync(join(tmpdir(),'polyspecs-unwind-'));
    try{
        const stdout=execFileSync('dotnet',['run','--project','Validation/Metadata/ExceptionReference.csproj',
            '--configuration','Release','--no-launch-profile','--artifacts-path',join(dir,'build')],
            {encoding:'utf8',timeout:90000,env:{...process.env,DOTNET_CLI_HOME:dir,DOTNET_NOLOGO:'1',DOTNET_CLI_TELEMETRY_OPTOUT:'1'}});
        return JSON.parse(stdout.trim().split('\n').at(-1));
    }finally{rmSync(dir,{recursive:true,force:true})}
}
export function captureException(lines,proof,folder){
    const lab='.work/SampleLab/',path=lab+'Builds/exception.values';
    const data=readFileSync(path),n=data.readUInt32LE();
    assert.equal(data.length,4+n*4);
    const playMode=Array.from({length:n},(_,i)=>data.readFloatLE(i*4+4));
    const xml=readFileSync('.work/nunit31/exception.xml','utf8');
    assert.match(xml,/<test-case [^>]*fullname="PolySpecs.Measurements.ExceptionChecks.SearchBeforeUnwind"[^>]*result="Passed"/);
    assert(xml.includes('Exception checks '+n+', measurements '+n));
    for(const [index,dir] of [[0,'CanvasLab'],[1,'CanvasLab'],[3,'CanvasTests']]){
        const copy=lab+'Assets/'+dir+'/'+files[index].split('/').at(-1);
        assert.equal(hash(copy),hash('Validation/'+files[index]));
        assert(statSync(copy).mtimeMs<=statSync(path).mtimeMs);
    }
    const script=readFileSync(join(folder,'Assets/Bridge.js'),'utf8');
    assert(script.includes(readFileSync('Validation/Interop/ExceptionTrace.js','utf8')));
    assert(script.includes('function polyExceptionFilters('));
    const blocks=[];
    let total=0;
    for(const row of lines.filter(x=>x.startsWith('Unwind data '))){
        const [,offset,encoded]=/^Unwind data (\d+) ([a-zA-Z0-9+/=]+)$/.exec(row)||[];
        assert.equal(+offset,total);
        const chunk=Buffer.from(encoded,'base64');
        assert.equal(chunk.toString('base64'),encoded);
        blocks.push(chunk);total+=chunk.length;
    }
    assert.equal(total%4,0);
    const output=Buffer.concat(blocks);
    const simulator=Array.from({length:total/4},(_,i)=>output.readFloatLE(4*i));
    const clr=dotnet(),same=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
    proof.comparison={sources:sources(),playMode,dotnet:clr,simulator,matchesDotnet:same(simulator,clr),
        matchesPlayMode:same(simulator,playMode),differences:same(simulator,playMode)?[]:['throwing predicate with nested rethrow']};
    verifyException(proof);
}
