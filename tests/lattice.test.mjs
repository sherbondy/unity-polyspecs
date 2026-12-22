import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {program,cohorts,signatures} from '../tools/mathematics-cases.mjs';
import {verifyLattice,compareLattice,verifyLatticeBits,latticeBits,readLattice} from '../tools/lattice-measures.mjs';

const file=name=>readFileSync(new URL('../Validation/'+name,import.meta.url));
const proof=JSON.parse(file('simulator/lattice.json'));
const bytes=file('lattice.bin.gz');
const pair=gunzipSync(bytes,{maxOutputLength:9*1024*1024});
const unity=pair.subarray(0,pair.length/2),replay=pair.subarray(pair.length/2);
const {pages,src}=program(cohorts);

test('Mathematics covers distinct public signatures, including overloads, on the same nine input sets',()=>{
    const current=JSON.parse(file('engine-api67.json')).modules['UnityEngine.MathematicsModule'];
    const keys=Object.entries(current).flatMap(([owner,methods])=>methods.map(([sig])=>owner+'::'+sig));
    const cases=pages.flat().map(e=>e.type+'::'+e.signature);
    assert.equal(signatures.length,9311);
    assert.equal(cases.length,keys.length);
    assert.equal(new Set(cases).size,cases.length);
    assert.deepEqual(cases.toSorted(),keys.toSorted());
    assert.equal(pages.length,359);
    assert(src.includes('public const int Inputs=9;'));
    const stats=verifyLattice(proof,bytes);
    assert.equal(stats.types,74);
    assert.equal(stats.signatures,9311);
    assert.equal(stats.values,514932);
    assert.equal(stats.calls,9*cases.length);
    assert(stats.exact>0&&stats.exact<=stats.values);
    const hits=verifyLatticeBits(proof.callIndex,proof.usage);
    assert(hits.bindings>0&&hits.managed>0&&hits.bindings+hits.managed===cases.length);
});

test('A managed call site is insufficient without an entered method from the same Lens',()=>{
    const bits=Buffer.from(proof.usage.bits,'base64');
    const indexes=Buffer.from(proof.callIndex,'base64');
    const bitAt=i=>indexes.readUInt16LE(2*i);
    const report={apiUsageId:proof.usage.id,methods:proof.usage.methods,
        apiReferences:{},apiUsageSlots:Array(proof.usage.slots).fill(null),emittedDeclarations:{}};
    let slot=-1,managed;
    for(const [i,e] of pages.flat().entries()){
        const k=e.type+'::'+e.signature;
        if(bitAt(i)<proof.usage.slots){
            report.apiReferences[k]='binding';
            report.apiUsageSlots[bitAt(i)]=k;
            slot=bitAt(i);
        }else{
            report.apiReferences[k]='managed';
            report.emittedDeclarations[k]=[bitAt(i)-proof.usage.slots];
            managed=k;
        }
    }
    assert.equal(latticeBits(report,proof.usage),proof.callIndex);
    const offset=proof.usage.slots+report.emittedDeclarations[managed][0];
    bits[offset>>3]&=~(1<<(offset&7));
    const missing={...proof.usage,bits:bits.toString('base64')};
    assert.throws(()=>verifyLatticeBits(proof.callIndex,missing),/execution evidence/);
    const spare=report.apiUsageSlots.findIndex((key,i)=>!key&&(bits[i>>3]&(1<<(i&7))));
    assert(spare>=0&&slot>=0);
    report.apiUsageSlots[spare]=managed;
    assert.throws(()=>latticeBits(report,missing),/No execution evidence/);
    indexes.writeUInt16LE(bitAt(0),2);
    assert.throws(()=>verifyLatticeBits(indexes.toString('base64'),proof.usage),/duplicated/);
    assert.throws(()=>verifyLattice({...proof,signatureVerified:false},bytes));
    const damaged=Buffer.from(bytes);damaged[16]^=1;
    assert.throws(()=>verifyLattice(proof,damaged));
});

test('Result comparison rejects missing, reordered and modified calls, including small changes to exact fields',()=>{
    const first=new Map();
    let cursor=4;
    for(const page of pages){
        const count=replay.readInt32LE(cursor);
        const data=cursor+4*(1+count);
        let last=0;
        for(let j=0;j<page.length;++j){
            const {name,owner,group}=page[j];
            const end=replay.readInt32LE(cursor+4*(1+j));
            const kind=owner==='Random'?'random':name.startsWith('shuffle')?'shuffle':
                group.startsWith('lanes')?'lane':name==='GetHashCode'?'hash':name==='ToString'?'text':null;
            if(kind&&!first.has(kind))first.set(kind,data+8*(kind==='random'?end-1:last));
            last=end;
        }
        cursor=data+8*last;
    }
    assert.equal(first.size,5);
    for(const [kind,at] of first){
        const damaged=Buffer.from(replay);
        const value=damaged.readDoubleLE(at);
        assert(Number.isFinite(value),kind);
        damaged.writeDoubleLE(value+Math.max(1,Math.abs(value))*1e-8,at);
        assert.throws(()=>compareLattice(unity,damaged),/lane/,kind);
    }
    const missing=Buffer.from(replay);
    missing.writeInt32LE(0,8);
    assert.throws(()=>compareLattice(unity,missing));
    const reordered=Buffer.concat([replay.subarray(0,4),replay.subarray(cursor),replay.subarray(4,cursor)]);
    assert.throws(()=>compareLattice(unity,reordered));
    assert.throws(()=>compareLattice(unity,replay.subarray(0,-1)));
    assert.throws(()=>readLattice(['Lattice data 1 384 AQI=']));
    assert.throws(()=>readLattice(['Lattice data 2 0 AQI=']));
});
