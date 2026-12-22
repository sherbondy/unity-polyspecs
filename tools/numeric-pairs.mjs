// Compare only outputs observed from the two builds. A signed SPK has
// no copy of the Unity results, expected checksums or tolerances.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {gunzipSync,gzipSync} from 'node:zlib';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export function numericPairs(label,suite,{phases,limit,values:expected,kind}){
    const title=label.toLowerCase();
    const n=suite.pages.length;
    const entries=suite.pages.flat();
    const size=4+phases*4*(n+entries.length);
    const marker=new RegExp('^'+label+' data ([1-9]\\d*) (0|[1-9]\\d*) ([A-Za-z0-9+/]{1,512}={0,2})$');

    function stream(bytes){
        let at=0;
        function get(){
            const x=bytes.readInt32LE(at);at+=4;
            return x;
        }
        assert.equal(get(),n);
        return {
            row(page){
                const size=get();
                assert.equal(size,page.length,'Wrong number of outputs');
                let last=0;
                const ends=page.map(()=>{
                    const i=get();
                    assert(i>last&&i<=limit,'Invalid result interval');
                    last=i;
                    return i;
                });
                return ends.map((end,index)=>Array.from({length:end-(ends[index-1]||0)},()=>{
                    const value=bytes.readDoubleLE(at);at+=8;
                    return value;
                }));
            },
            done(){assert.equal(at,bytes.length,'Unexpected trailing results')}
        };
    }

    function compare(reference,actual,visit){
        const target=stream(reference),replay=stream(actual);
        const counts={};
        let calls=0,exact=0,values=0,worstFloat=0,worstDouble=0;
        for(let phase=0;phase<phases;phase++){
            for(const page of suite.pages){
                const expected=target.row(page),received=replay.row(page);
                for(let i=0;i<page.length;i++){
                    const e=page[i],a=received[i],b=expected[i];
                    const id=e.type+'::'+e.signature+' input '+phase;
                    assert.equal(a.length,b.length,id);
                    if(visit)visit(e,phase,[...b],[...a]);

                    const stats=counts[e.type]??=[0,0,0];
                    ++calls;++stats[0];
                    for(let j=0;j<a.length;j++){
                        ++values;++stats[1];
                        if(Object.is(a[j],b[j])){++exact;++stats[2];continue}
                        const gap=Math.abs(a[j]-b[j])/Math.max(1,Math.abs(b[j]));
                        // Never allow a rounded integer, state word, index, hash,
                        // character or boolean to pass a floating tolerance.
                        const type=kind(e,j,a.length);
                        const tolerance=type==='exact'?0:type==='double'?1e-12:1e-5;
                        assert(Number.isFinite(gap)&&gap<=tolerance&&(tolerance||a[j]===b[j]),
                            id+' lane '+j+' expected '+b[j]+' received '+a[j]);
                        if(type==='double')worstDouble=Math.max(worstDouble,gap);
                        else worstFloat=Math.max(worstFloat,gap);
                    }
                }
            }
        }
        target.done();replay.done();
        return {signatures:entries.length,types:Object.keys(counts).length,inputs:phases,calls,values,exact,
            worstFloat,worstDouble,perType:counts};
    }

    function decode(lines){
        const out=[Buffer.alloc(4)],dictionary=[];
        out[0].writeInt32LE(n);
        let page=0,offset=0,complete=false,cells=0;
        const parts=[];
        function flush(){
            if(!page)return;
            const bytes=Buffer.concat(parts);
            parts.length=0;
            let at=0;
            function take(){const value=bytes.readUInt16LE(at);at+=2;return value}
            const size=take();
            assert.equal(size,suite.pages[(page-1)%n].length,'Invalid page length');
            const ends=Array.from({length:size},take);
            const used=ends.at(-1);
            cells+=used;
            assert(ends.every((v,i)=>v>(ends[i-1]||0)&&v<=limit));
            const row=Buffer.alloc(4+4*size+8*used);
            row.writeInt32LE(size);
            ends.forEach((v,i)=>row.writeInt32LE(v,4+4*i));
            for(let i=0;i<used;i++){
                const token=take();
                let value;
                if(token===65535){
                    value=bytes.readDoubleLE(at);
                    at+=8;
                    if(dictionary.length<65535)dictionary.push(value);
                }else{
                    assert(token<dictionary.length,'Unknown numeric sample');
                    value=dictionary[token];
                }
                row.writeDoubleLE(value,4+4*size+8*i);
            }
            assert.equal(at,bytes.length,'Unexpected numeric data');
            out.push(row);
        }
        for(const line of lines){
            if(line.startsWith(label+' | ')){
                assert(!complete);
                assert.equal(page,phases*n);
                flush();
                assert.equal(line,label+' | '+(entries.length*phases)+' calls, '+cells+' values captured');
                complete=true;
                continue;
            }
            if(!line.startsWith(label+' data '))continue;
            const m=marker.exec(line);
            assert(m&&!complete);
            if(+m[1]!==page){
                flush();
                ++page;
                assert.equal(+m[1],page);
                assert(page<=phases*n);
                offset=0;
            }
            assert.equal(+m[2],offset);
            assert.equal(offset%384,0);
            const bytes=Buffer.from(m[3],'base64');
            assert(bytes.length>0&&bytes.length<=384&&bytes.length%2===0&&bytes.toString('base64')===m[3]);
            offset+=bytes.length;
            assert(offset<=2+2*26+10*limit);
            parts.push(bytes);
        }
        assert(complete,'Missing end of numeric trace');
        return Buffer.concat(out);
    }

    // A public method attached to a managed call site only counts when its
    // body ran. Direct bindings have a separate bitmap prefix. Retain one
    // bit index per declaration, in the same order as the generated source.
    function bitmap(usage){
        const {slots,methods,bits}=usage;
        assert(Number.isSafeInteger(slots)&&Number.isSafeInteger(methods)&&slots>0&&methods>0&&slots+methods<=65536);
        const raw=Buffer.from(bits,'base64');
        assert.equal(raw.length,Math.ceil((slots+methods)/8));
        assert.equal(raw.toString('base64'),bits);
        return i=>Number.isInteger(i)&&i>=0&&i<slots+methods&&!!(raw[i>>3]&(1<<(i&7)));
    }

    function callBits(report,usage){
        const marked=bitmap(usage);
        assert.equal(report.apiUsageId,usage.id);
        assert.equal(report.methods,usage.methods);
        assert.equal(report.apiUsageSlots.length,usage.slots);
        const slots=new Map(report.apiUsageSlots.map((k,i)=>[k,i]));
        const trace=Buffer.alloc(2*entries.length);
        for(let i=0;i<entries.length;i++){
            const entry=entries[i],key=entry.type+'::'+entry.signature;
            const kind=report.apiReferences[key];
            assert(['binding','managed'].includes(kind),'Uncompiled numeric declaration '+key);
            const bit=kind==='binding'?slots.get(key):
                report.emittedDeclarations[key]?.map(index=>index+usage.slots).find(marked);
            assert(marked(bit),'No execution evidence for '+key);
            trace.writeUInt16LE(bit,2*i);
        }
        return trace.toString('base64');
    }

    function verifyBits(index,usage){
        const marked=bitmap(usage);
        const trace=Buffer.from(index,'base64');
        assert.equal(trace.length,2*entries.length);
        assert.equal(trace.toString('base64'),index);
        const seen=new Set();
        let bindings=0;
        for(let i=0;i<entries.length;i++){
            const bit=trace.readUInt16LE(2*i);
            assert(!seen.has(bit)&&marked(bit),'Missing or duplicated execution evidence at '+i);
            seen.add(bit);
            if(bit<usage.slots)++bindings;
        }
        return {bindings,managed:entries.length-bindings};
    }

    function capture(lines,proof,parent,report){
        assert.equal(report.packageId,'dev.polyspecs.tests.'+title);
        assert.equal(report.unity,'6000.7.1f1');
        assert(report.accepted&&report.signatureVerified&&proof.usage);
        proof.callIndex=callBits(report,proof.usage);
        const first=readFileSync(join(parent,title+'.values')),second=decode(lines);
        const stats=compare(first,second);
        if(expected!=null)assert.equal(stats.values,expected);
        assert.equal(first.length,second.length);
        const bytes=gzipSync(Buffer.concat([first,second]),{level:9});
        proof.comparison={...stats,sourceSha256:sha(suite.src),unitySha256:sha(first),simulatorSha256:sha(second),captureSha256:sha(bytes)};
        return bytes;
    }

    function verify(proof,bytes,visit){
        assert.equal(proof.packageId,'dev.polyspecs.tests.'+title);
        assert.equal(proof.unity,'6000.7.1f1');
        assert.equal(proof.runner,'Lens Studio Simulator');
        assert(proof.signatureVerified&&proof.packageBytes>0&&proof.packageBytes<=25000000);
        assert.equal(proof.errors,0);
        assert(proof.usage?.entered&&proof.usage?.reached);
        verifyBits(proof.callIndex,proof.usage);
        assert.equal(proof.comparison.captureSha256,sha(bytes));
        const pair=gunzipSync(bytes,{maxOutputLength:9*1024*1024});
        assert(pair.length%2===0);
        if(expected!=null)assert.equal(pair.length,2*(size+8*expected));
        const left=pair.subarray(0,pair.length/2),right=pair.subarray(pair.length/2);
        const stats=compare(left,right,visit);
        assert.deepEqual(proof.comparison,{...stats,sourceSha256:sha(suite.src),unitySha256:sha(left),simulatorSha256:sha(right),captureSha256:sha(bytes)});
        assert.equal(stats.calls,entries.length*phases);
        if(expected!=null)assert.equal(stats.values,expected);
        return stats;
    }

    return {capture,verify,compare,decode,callBits,verifyBits};
}
