import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

function transport(){
    const sdk='Playground/Packages/com.polyspecs.bridge/';
    const sources=['tools/http-lab.mjs',sdk+'Tools~/http-adapter.mjs',sdk+'Runtime~/lensRead.js',sdk+'Runtime~/requests.js'];
    return Object.fromEntries(sources.map(f=>[f,createHash('sha256').update(readFileSync(f)).digest('hex')]));
}

// Each completed request contributes a field from the async callback,
// five scalars and five field lookups. Check all padding and null markers.
export function protocolRows(encoded){
    const bytes=Buffer.from(encoded,'base64');
    assert.equal(bytes.byteLength,655*4);
    assert.equal(bytes.toString('base64'),encoded);
    let offset=0;
    function read(){
        const value=bytes.readFloatLE(offset);
        offset+=4;
        assert(Number.isInteger(value));
        return value;
    }
    const text=()=>{
        const n=read();
        assert(Number.isInteger(n)&&n>=-1&&n<=20);
        const values=Array.from({length:20},read);
        assert(values.every(n=>n>=0&&n<=65535));
        assert(values.slice(Math.max(0,n)).every(n=>n===0));
        return n<0?null:String.fromCharCode(...values.slice(0,n));
    };
    const rows=[];
    for(const id of ['final','empty','redirect','reject','body']){
        const empty=id==='empty',rejected=id==='reject',hasBody=id==='body';
        const round=empty?null:'5';
        const row={id,callback:text(),version:read(),result:read(),status:read(),size:read(),count:read(),
            header:text(),trailer:text(),duplicate:text(),sent:text(),round:text()};
        assert.deepEqual(row,{id,callback:round,version:id==='final'?0:2,result:rejected?3:1,
            status:rejected?422:200,size:hasBody?3:11,count:empty?-1:4,header:'before',
            trailer:empty?null:'after',duplicate:empty?null:'a,b',sent:empty?null:hasBody?'3':'0',round},id);
        rows.push(row);
    }
    assert.equal(offset,bytes.length);
    return rows;
}
const evidence=componentEvidence({
    name:'Protocol',id:'protocol',test:'TrailingFields',count:655,checks:58,tolerance:0,
    clientDir:'RequestLab',testsDir:'RequestTests',localBuild:true,
    validate(reference,actual,proof){
        assert.equal(proof.unity,'6000.7.1f1');
        assert.deepEqual(proof.transport,transport());
        const {comparison:q}=proof;
        assert.deepEqual(protocolRows(q.reference),protocolRows(q.simulator));
    }
});
export const verifyProtocol=evidence.verify;
export function captureProtocol(lines,proof,folder){
    const doc=JSON.parse(readFileSync(join(folder,'../scene.json')));
    assert.equal(doc.webOrigins.length,1);
    assert.match(doc.webOrigins[0],/^http:\/\/127\.0\.0\.1:\d+$/);
    assert.deepEqual(doc.webAdapterOrigins,doc.webOrigins);
    proof.transport=transport();
    evidence.capture(lines,proof,folder);
}
