import assert from 'node:assert/strict';
import {validateBits} from '../Playground/Packages/com.polyspecs.bridge/Tools~/api-usage.mjs';

export function verifyUsage(proof){
    const q=proof.usage;
    assert(q&&/^[0-9a-f]{64}$/.test(q.id),'Missing API map');
    assert.equal(q.methods,proof.methods);
    assert.equal(q.slots,q.siteDeclarations);
    assert.equal(q.methods,q.emittedMethods);
    assert(q.methods>0&&q.methods<=65536&&q.slots>0&&q.slots<10000000);
    const has=validateBits(q.bits,q.slots,q.methods);
    let reached=0,entered=0;
    for(let i=0;i<q.slots;i++)if(has(i))reached++;
    for(let i=0;i<q.methods;i++)if(has(i+q.slots))entered++;
    assert(reached>0&&entered>0);
    assert.equal(reached,q.reached);assert.equal(entered,q.entered);
    assert(Number.isInteger(q.enteredPublicDeclarations)&&q.enteredPublicDeclarations>=0&&q.enteredPublicDeclarations<=entered);
    return i=>has(i+q.slots);
}

// The compiler assigns every emitted method to its actual assembly. The
// namespace filter restricts a broad first-pass DLL to the target library.
export function captureOwner(proof,report,symbols,test){
    const members=report.apiUsageAssemblies[test.owner];
    assert.equal(members.length,report.managedMethods[test.owner]);
    assert.equal(symbols.length,proof.methods);
    const ids=members.filter(i=>symbols[i].startsWith(test.prefix));
    assert(ids.length>0,'No package methods');
    return ids;
}

export function verifyOwner(proof){
    const hit=verifyUsage(proof),row=proof.comparison,ids=row.dependencyIds;
    assert.equal(ids.length,row.dependencyMethods);
    assert(ids.every((i,n)=>Number.isInteger(i)&&i>=0&&i<proof.methods&&(!n||ids[n-1]<i)));
    const entered=ids.filter(hit).length;
    assert(entered>0,'No method in the declared dependency executed');
    return entered;
}
