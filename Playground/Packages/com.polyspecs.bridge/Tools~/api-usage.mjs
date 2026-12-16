// Decode a private Lens log using the report from that exact build.
// The logged bit vectors contain no names. Keep the expanded output local.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export function validateBits(bitmap,slots,methods){
    assert([slots,methods].every(n=>Number.isSafeInteger(n)&&n>=0),'Bad slot count');
    const bytes=Buffer.from(bitmap,'base64'),total=slots+methods;
    assert.equal(bytes.toString('base64'),bitmap,'Non-canonical usage data');
    assert.equal(bytes.length,Math.ceil(total/8),'Incomplete usage data');
    if(total%8)assert.equal(bytes.at(-1)>>>(total%8),0,'Unexpected bits past end');
    return i=>!!(bytes[i>>>3]&(1<<(i&7)));
}

export function decodeUsage(report,snapshot){
    const slots=report.apiUsageSlots;
    assert(Array.isArray(slots)&&/^[0-9a-f]{64}$/.test(report.apiUsageId),'Build with API usage enabled');
    assert.equal(report.apiUsageId,snapshot.id,'Different API map');
    assert.equal(report.methods,snapshot.methods,'Method count mismatch');
    assert.equal(slots.length,snapshot.slots,'Declaration count mismatch');
    assert.equal(new Set(slots).size,slots.length,'Duplicate declaration');
    const marked=validateBits(snapshot.bits,slots.length,report.methods);
    const reached=[],untouched=[],entered=[];
    const entries=new Set();
    for(let i=0;i<report.methods;i++)if(marked(slots.length+i))entries.add(i);
    for(const [index,name] of slots.entries()){
        assert(Object.hasOwn(report.apiReferences,name),'Unknown declaration');
        (marked(index)?reached:untouched).push(name);
    }
    for(const [name,indices] of Object.entries(report.emittedDeclarations||{})){
        for(const i of indices)assert(Number.isSafeInteger(i)&&i>=0&&i<report.methods,'Bad method index');
        if(indices.some(i=>entries.has(i)))entered.push(name);
    }
    const assemblies=Object.create(null),claimed=new Set();
    for(const [name,ids] of Object.entries(report.apiUsageAssemblies||{})){
        assert.equal(ids.length,report.managedMethods[name],'Wrong assembly size');
        for(const i of ids){
            assert(Number.isSafeInteger(i)&&i>=0&&i<report.methods&&!claimed.has(i),'Bad assembly method index');
            claimed.add(i);
        }
        assemblies[name]={compiled:ids.length,entered:ids.filter(i=>entries.has(i)).length};
    }
    if(report.apiUsageAssemblies)assert.equal(claimed.size,report.methods,'Incomplete method ownership');
    const libraries=Object.create(null);
    for(const [name,library] of Object.entries(report.managedLibraries||{})){
        const ids=library.methods;
        assert.equal(new Set(ids).size,ids.length);
        for(const i of ids)assert(Number.isSafeInteger(i)&&i>=0&&i<report.methods,'Bad library method index');
        libraries[name]={compiled:ids.length,entered:ids.filter(i=>entries.has(i)).length};
    }
    return {
        totals:{siteDeclarations:slots.length,reached:reached.length,emittedMethods:report.methods,
            entered:entries.size,enteredPublicDeclarations:entered.length},
        assemblies,libraries,reached:reached.sort(),untouched:untouched.sort(),entered:entered.sort()
    };
}

// Accept exactly one complete stream. Never combine two refreshes or
// attempt to fill missing bits from another run.
export function readUsage(report,lines){
    let snapshot,offset=0,done=false;
    const chunks=[];
    for(const raw of lines){
        const line=raw.replace(/^.*?\[PolySpecs\]\s*/,'').trim();
        if(!/^API (map|bits|end)\b/.test(line))continue;
        assert(!done,'Select only one usage snapshot');
        const start=/^API map ([a-f0-9]{64}) (\d+) (\d+) (\d+)$/.exec(line);
        if(start){
            assert(!snapshot,'Interleaved usage data');
            const [,id,slots,methods,size]=start;
            snapshot={id,slots:Number(slots),methods:Number(methods)};
            assert.equal(Number(size),Math.ceil((snapshot.slots+snapshot.methods)/8));
            continue;
        }
        assert(snapshot,'No API map header');
        if(line==='API end '+snapshot.id){done=true;continue;}
        const part=/^API bits (\d+) ([A-Za-z0-9+/]+=*)$/.exec(line);
        assert(part&&Number(part[1])===offset,'Missing or unexpected API line');
        const bytes=Buffer.from(part[2],'base64');
        assert(bytes.length>0&&bytes.length<=384&&bytes.toString('base64')===part[2],'Invalid API chunk');
        offset+=bytes.length;chunks.push(bytes);
    }
    assert(done,'Missing API map or end marker');
    snapshot.bits=Buffer.concat(chunks).toString('base64');
    const detail=decodeUsage(report,snapshot);
    return {snapshot,detail};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    const [report,log]=process.argv.slice(2);
    if(!report||!log)throw Error('Usage: node api-usage.mjs report.json preview.log');
    const {detail}=readUsage(JSON.parse(readFileSync(report,'utf8')),readFileSync(log,'utf8').split(/\r?\n/));
    process.stdout.write(JSON.stringify(detail,null,2)+'\n');
}
