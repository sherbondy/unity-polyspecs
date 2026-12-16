// Collect invocation counts by original method index. Assembly membership
// comes from Unity reflection at compile time, never a namespace heuristic.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {verifyUsage} from './usage-evidence.mjs';

export function collectLibraries(lines,proof,folder){
    const report=JSON.parse(readFileSync(join(folder,'..','report.json')));
    assert.equal(report.sha256,proof.packageSha256);
    assert.equal(report.methods,proof.methods);
    const calls=readEntries(lines,proof);
    proof.libraries={};
    for(const [name,{version,sha256,methods}] of Object.entries(report.managedLibraries)){
        assert.equal(methods.length,report.managedMethods[name]);
        proof.libraries[name]={version,sha256,entries:methods.map(id=>[id,calls[id]])};
    }
}

export function readEntries(lines,proof){
    const calls=[];
    for(const line of lines.filter(v=>v.startsWith('DLL entries '))){
        const [,offset,rows]=/^DLL entries (\d+) (\[.*\])$/.exec(line)||[];
        assert.equal(Number(offset),calls.length);
        const array=JSON.parse(rows);
        assert(Array.isArray(array)&&array.length>0&&array.length<=64);
        assert(array.every(n=>Number.isSafeInteger(n)&&n>=0));
        calls.push(...array);
    }
    assert.equal(calls.length,proof.methods);
    if(proof.usage){
        const hit=verifyUsage(proof);
        for(const [id,n] of calls.entries())assert.equal(hit(id),n>0,'Disagreement on method '+id);
    }
    return calls;
}

export function verifyLibraries(proof,expected){
    const ids=new Set(),hit=verifyUsage(proof);
    for(const [name,{sha256,version,compiled,entered,invocations}] of Object.entries(expected)){
        const image=proof.libraries[name];
        assert.equal(image.sha256,sha256);
        assert.equal(image.version,version);
        assert.equal(image.entries.length,compiled);
        let last=-1,total=0,ran=0;
        for(const [id,n] of image.entries){
            assert(Number.isInteger(id)&&id>last&&id<proof.methods&&!ids.has(id));
            assert(Number.isSafeInteger(n)&&n>=0);
            last=id;
            ids.add(id);
            assert.equal(hit(id),n>0,'Library entry count and usage snapshot differ');
            ran+=n>0?1:0;
            total+=n;
        }
        assert.equal(ran,entered);
        assert.equal(total,invocations);
    }
}
