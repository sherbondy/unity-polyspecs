import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {cases,emit,signatures} from './conversion-cases.mjs';

const hash=b=>createHash('sha256').update(b).digest('hex');
const total=cases.length+422;
const marker='Alloy | '+total+' observations PASS';
const limit=512*1024;
function inputs(root){
    const runtime=join(root,'Players/Alloy/Runtime');
    const calls=read(join(runtime,'AlloyCalls.cs'));
    assert.equal(calls.toString('utf8'),emit(),'Regenerate the typed conversion callers');
    return [hash(calls),hash(read(join(runtime,'AlloyTrial.cs'))),
        ...['Editor/AlloyExport.cs','Interop/AlloyTrace.js','Runtime/AlloyCapture.cs','Fixtures/Alloy.asmdef']
            .map(file=>hash(read(join(root,'Players/Alloy',file)))),
        ...['LinqTrial','NumericTrial'].map(x=>hash(read(join(root,'Runtime',x+'.cs'))))];
}

export function observations(bytes){
    assert(bytes.length<=limit&&bytes.readUInt32LE()===total,'Conversion count');
    let pos=4;
    const words=Array.from({length:total},()=>{
        const length=bytes.readUInt32LE(pos)*2;
        pos+=4;
        assert(length&&length<=bytes.length-pos,'Truncated conversion');
        pos+=length;
        return bytes.toString('utf16le',pos-length,pos);
    });
    assert.equal(pos,bytes.length,'Unexpected conversion result');
    return words;
}

function decode(value){
    assert(typeof value==='string'&&value.length<=Math.ceil(limit/3)*4);
    const bytes=Buffer.from(value,'base64');
    assert.equal(bytes.toString('base64'),value,'Noncanonical base64');
    return bytes;
}
function compare(desktop,lens){
    const a=observations(desktop),b=observations(lens);
    let exceptions=0;
    for(const [index,value] of a.entries()){
        assert.equal(b[index],value,cases[index]?.expr??'Query '+(index-cases.length));
        if(value.startsWith('!'))exceptions++;
    }
    assert(exceptions>0&&exceptions<a.length);
    return {cases:cases.length,signatures:signatures.length,exceptions,query:a.length-cases.length};
}
export function verifyAlloy(p,root='Validation'){
    assert.equal(p.runner,'Lens Studio Simulator');
    assert.equal(p.label,'alloy');
    assert.equal(p.packageId,'dev.polyspecs.tests.alloy');
    assert.equal(p.mode,'Standalone');
    assert.equal(p.unity,'6000.7.1f1');
    assert.equal(p.signatureVerified,true);
    assert(Number.isSafeInteger(p.packageBytes)&&p.packageBytes>0&&p.packageBytes<=25_000_000);
    assert.equal(p.errors,0);
    assert.equal(p.warningCount,0);
    assert.equal(p.checkpoints.filter(q=>q===marker).length,1);
    assert(p.checkpoints.some(q=>q.startsWith('60 frames |')));
    assert(Number.isSafeInteger(p.usage.entered)&&p.usage.entered>=45);
    const r=p.alloy,desktop=decode(r.desktop),lens=decode(r.lens);
    assert.deepEqual(r.sources,inputs(root));
    assert.equal(r.desktopSha256,hash(desktop));
    assert.equal(r.lensSha256,hash(lens));
    const summary=compare(desktop,lens);
    assert.deepEqual(r.summary,summary);
    return summary;
}
export function captureAlloy(lines,p,parent,root='Validation'){
    const bridge=read(join(parent,'Project/Assets/Bridge.js'),'utf8');
    const trace=read(join(root,'Players/Alloy/Interop/AlloyTrace.js'),'utf8');
    assert(bridge.includes(trace.trim()),'Alloy trace differs from source');
    const desktop=read(join(parent,'alloy.values'));
    const log=read(join(parent,'capture.log'),'utf8');
    assert(log.includes('Alloy measurements '+total+' True')&&!log.includes('Exception:'));
    const rows=lines.filter(l=>l.startsWith('Alloy '));
    assert.equal(rows.pop(),marker);
    assert(desktop.length<=limit);
    const lens=Buffer.alloc(desktop.length);
    let pos=0;
    for(const line of rows){
        const row=/^Alloy data (0|[1-9]\d*) (\S+)$/.exec(line);
        assert(row&&Number(row[1])===pos,'Missing conversion data');
        const block=decode(row[2]);
        assert(block.length>0&&block.length===Math.min(384,lens.length-pos));
        block.copy(lens,pos);
        pos+=block.length;
    }
    assert.equal(pos,lens.length);
    p.alloy={sources:inputs(root),desktop:desktop.toString('base64'),desktopSha256:hash(desktop),
        lens:lens.toString('base64'),lensSha256:hash(lens),summary:compare(desktop,lens)};
    verifyAlloy(p,root);
}
