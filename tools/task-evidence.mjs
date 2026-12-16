// The Unity Editor does not deliver EndOfFrameAsync in batch mode.
// Record actual runs of a rendering macOS player. Never publish its binary,
// Unity logs, device identifiers or paths from the private test installation.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,realpathSync,statSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {requireComparison} from './simulator-receipt.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const base=join(root,'Validation'),work=join(root,'.work/SampleLab');
const data=path=>JSON.parse(readFileSync(path,'utf8'));
const digest=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const file=join(base,'tasks.json');
const count=106;
const client=join(base,'Runtime/TaskTrial.cs');
const sources=()=>Object.fromEntries(['Runtime/TaskTrial.cs','Runtime/TaskPlayer.cs','Interop/TaskTrace.js',
    'Editor/TaskReference.cs','Editor/TaskTrials.cs'].map(name=>[name,digest(join(base,name))]));
const lens=()=>data(join(base,'simulator/tasks.json'));

function latest(name){
    const builds=realpathSync(join(work,'Builds'));
    const dir=realpathSync(readFileSync(join(builds,'latest-'+name+'.txt'),'utf8').trim());
    assert.equal(dirname(dir),builds);
    return dir;
}

export function validateTasks(record=data(file),proof=lens()){
    requireComparison(proof,'tasks','tasks');
    assert.deepEqual(record.source,sources());
    assert.equal(record.unity,proof.unity);
    assert.equal(record.packageSha256,proof.packageSha256);
    assert.equal(record.scriptSha256,proof.scriptSha256);
    assert(proof.diagnostics.includes('PS338'),'Missing worker-thread notice');
    assert.equal(record.checks,count);
    assert.equal(record.runs.length,3);
    assert.equal(record.player,'macOS');
    for(const r of record.runs)assert.deepEqual(r,{renderer:'Metal',checks:count,status:'passed'});
    assert(proof.checkpoints.includes('Tasks | '+count+' checks, await, delay, results, faults and cancellation PASS'));
    return record;
}

function capture(){
    const proof=lens();
    const dir=latest('task-reference');
    const binary=join(dir,'TaskReference.app/Contents/MacOS/SampleLab');
    assert.match(dir,/TaskReference-[a-f0-9]{32}$/);
    const built=statSync(binary);
    assert(built.isFile()&&built.size);
    for(const src of [client,join(base,'Runtime/TaskPlayer.cs')]){
        const installed=join(work,'Assets/RequestLab',src.slice(src.lastIndexOf('/')+1));
        assert.equal(digest(src),digest(installed));
        assert(statSync(installed).mtimeMs<=built.mtimeMs,'Rebuild the Unity reference after editing the client');
    }
    const runs=['player.log','player-1.log','player-2.log'].map(name=>{
        const log=join(dir,name);
        assert(statSync(log).mtimeMs>=built.mtimeMs);
        const lines=readFileSync(log,'utf8').split(/\r?\n/);
        const stamp='PolySpecs task reference | '+proof.unity+' | Metal | '+count+' checks | PASS';
        assert.deepEqual(lines.filter(x=>x.startsWith('PolySpecs task reference')), [stamp]);
        assert(!lines.some(x=>/Exception:|Assertion failed|Fatal Error/.test(x)),'Check reference errors');
        return {renderer:'Metal',checks:count,status:'passed'};
    });
    const game=latest('tasks');
    const report=data(join(game,'report.json'));
    assert(report.accepted&&report.signatureVerified&&report.packageId===proof.packageId);
    assert.equal(digest(join(game,'PolySpecs.spk')),proof.packageSha256);
    const bridge=join(game,'Project/Assets/Bridge.js');
    assert.equal(digest(bridge),proof.scriptSha256);
    assert.equal(report.sha256,proof.packageSha256);
    assert(readFileSync(bridge,'utf8').includes(readFileSync(join(base,'Interop/TaskTrace.js'),'utf8')));
    assert(statSync(bridge).mtimeMs>=statSync(join(work,'Assets/RequestLab/TaskTrial.cs')).mtimeMs);
    return validateTasks({source:sources(),player:'macOS',unity:proof.unity,checks:count,runs,
        packageSha256:proof.packageSha256,scriptSha256:proof.scriptSha256},proof);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    if(process.argv.includes('--record'))writeFileSync(file,JSON.stringify(capture(),null,2)+'\n');
    const result=validateTasks();
    console.log(result.checks+' task checks, '+result.runs.length+' Unity player runs, one signed Simulator run');
}
