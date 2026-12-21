// Generated tracker data only. Check each public API sample and every
// edge of the acquisition sequence independent of the C# visitor.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {basename,join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {requireSimulation} from './simulator-receipt.mjs';

const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const files=['Editor/NodeTrials.cs','Runtime/NodeTrial.cs','Interop/NodeTrace.js'];
const sources=()=>Object.fromEntries(files.map(f=>[f,hash('Validation/'+f)]));
const read=file=>readFileSync(file,'utf8');
const frames=48;
function windowMask(f){
    if(f<=2||f>=46)return 0;
    if(f<=8||f>=33&&f<=35)return 1;
    if(f>=15&&f<=21||f>=41)return 2;
    return 3;
}
const pop=mask=>(mask&1)+((mask>>1)&1);
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' vs '+b);
export function verifyTrackedNodes(proof){
    requireSimulation(proof,'trackednodes','dev.polyspecs.tests.trackednodes');
    assert.equal(proof.errors,0);
    const q=proof.comparison;
    assert.deepEqual(q.sources,sources());
    assert.equal(q.input,'Generated poses');
    assert.equal(q.rate,32);
    assert.equal(q.rows.length,frames);
    let acquired=0,lost=0,total=0,checks=0;
    for(let i=0;i<frames;i++){
        const f=i+1,row=q.rows[i];
        assert.equal(row.length,17);
        assert(row.every(Number.isFinite));
        const mask=windowMask(f),prev=windowMask(f-1),moving=mask&prev;
        const x=.125+f/512;
        const held=mask&((f%7<3?1:0)|(f%5<2?2:0));
        const number=pop(mask);
        acquired+=pop(mask&~prev);lost+=pop(prev&~mask);
        total+=24*number;
        assert.deepEqual(row.slice(0,2),[f,f]);
        // Seven head and inventory assertions run every frame. Each
        // tracked hand adds the device, skeleton and finger checks. A
        // second consecutive sample also tests four velocity readings.
        checks+=7+136*number+4*pop(moving);
        assert.equal(row[2],checks);
        assert.deepEqual(row.slice(3,7),[mask,held,number,24*number]);
        close(row[7],mask&1?-x:0);
        close(row[8],mask&2?x:0);
        assert.equal(row[9],moving);
        close(row[10],pop(moving)/16);
        assert.deepEqual(row.slice(11),[acquired,lost,acquired,lost,acquired,lost]);
    }
    assert.equal(acquired,4);
    assert.equal(lost,4);
    assert.equal(checks,9420);
    assert.equal(total,1560);
    const marker='Tracked devices | 48 frames, '+checks+' checks PASS';
    assert.equal(proof.checkpoints.filter(x=>x===marker).length,1);
    return {frames,checks,acquired,lost,bones:total};
}
export function captureTrackedNodes(lines,proof,folder){
    const dir=resolve(folder,'..'),project=resolve(dir,'../../..');
    assert.match(basename(resolve(dir,'..')),/^Rigs-[a-f0-9]{32}$/);
    assert.equal(basename(dir),'trackednodes');
    assert.equal(hash(join(project,'Assets/NodeTrial.cs')),hash('Validation/Runtime/NodeTrial.cs'));
    assert.equal(hash(join(project,'AgentScripts/NodeTrials.cs')),hash('Validation/Editor/NodeTrials.cs'));
    assert.equal(hash(join(project,'Inputs/NodeTrace.js')),hash('Validation/Interop/NodeTrace.js'));
    assert(read(join(folder,'Assets/Bridge.js')).includes(read('Validation/Interop/NodeTrace.js').trim()));
    const rows=lines.filter(x=>x.startsWith('Device ')).map(x=>x.slice(7).split(' ').map(Number));
    proof.comparison={sources:sources(),input:'Generated poses',rate:32,rows};
    return verifyTrackedNodes(proof);
}
