import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { readStrands,compareStrands,verifyStrands } from '../tools/strands-measures.mjs';

function poses() {
    const data=Buffer.alloc(4+25*(4+2*28));
    data.writeUInt32LE(2,0);
    let off=4;
    for(let frame=0;frame<=24;frame++){
        data.writeUInt32LE(frame===0?1:frame*8,off);
        off+=4;
        for(let i=0;i<2;i++){
            data.writeFloatLE(frame*.1+i,off+4);
            data.writeFloatLE(1,off+24);
            off+=28;
        }
    }
    return data;
}
function sample() {
    const source=poses();
    const lines=Array.from({length:4},(_,n)=>
        'Strands intervals '+(48*n)+' '+JSON.stringify(Array.from({length:48},(_,i)=>i===0?50000:20000)));
    for(let i=0;i<source.length;i+=384)
        lines.push('Strands data '+i+' '+source.subarray(i,i+384).toString('base64'));
    lines.push('Strands | Damping 192 frames');
    return {lines,source};
}
const revision='8345d25a8e4898b9d10415eda1cdb64faa5a9fdf';

test('pose pairs count drift by frame and bone independent of quaternion sign',()=>{
    const {source,lines}=sample();
    const both=Buffer.concat([source,readStrands(lines,'springchain',2)]);
    const i=source.length+8;
    both.writeFloatLE(-1,i+24);
    both.writeFloatLE(.0011,i+60+28);
    both.writeFloatLE(Math.sin(.2*Math.PI/180),i+120+12);
    both.writeFloatLE(Math.cos(.2*Math.PI/180),i+120+24);
    const stats=compareStrands(both);
    assert.equal(stats.count,50);
    assert.equal(stats.close,48);
    assert.equal(stats.samples[0].close,2);
    assert.equal(stats.samples[1].positionBone,1);
    assert.equal(stats.samples[2].rotationBone,0);
    assert.equal(stats.samples[2].frame,16);
    assert.equal(stats.late,4);
    assert.equal(stats.p95,20);
    assert(stats.maxMeters>.001&&stats.maxMeters<.0012);
    assert(Math.abs(stats.maxDegrees-.4)<1e-6);
    assert.equal(stats.moved,48);
    assert.equal(stats.responded,48);
});

test('pose transport rejects skipped, duplicated, wrong scene and missing timing records',()=>{
    const {lines}=sample();
    const read=records=>readStrands(records,'springchain',2);
    for(const i of [0,1,4,6,lines.length-1]){
        assert.throws(()=>read(lines.filter((_,n)=>n!==i)));
        assert.throws(()=>read([...lines.slice(0,i),lines[i],...lines.slice(i)]));
    }
    assert.throws(()=>readStrands(lines,'effector',2));
    assert.throws(()=>readStrands(lines,'springchain',3));
    assert.throws(()=>read([lines[0].replace('50000','0'),...lines.slice(1)]));
});

test('pose captures reject nonfinite joints, malformed rotations, truncated and out of sync pairs',()=>{
    const {lines,source}=sample();
    const data=Buffer.concat([source,readStrands(lines,'springchain',2)]);
    assert.throws(()=>compareStrands(data.subarray(1)));
    assert.throws(()=>compareStrands(data.subarray(0,-1)));
    for(const [offset,value] of [[8,NaN],[32,0],[source.length+36,Infinity],[source.length+28,.9]]){
        const b=Buffer.from(data);
        b.writeFloatLE(value,offset);
        assert.throws(()=>compareStrands(b));
    }
    const b=Buffer.from(data);
    b.writeUInt32LE(7,source.length+64);
    assert.throws(()=>compareStrands(b));
});

test('verification recomputes the measurements from the full signed preview and player pairs',()=>{
    const {lines,source}=sample();
    const data=Buffer.concat([source,readStrands(lines,'springchain',2)]);
    const bytes=gzipSync(data);
    const record={label:'springchain',packageId:'dev.polyspecs.tests.springchain',
        packageBytes:500000,signatureVerified:true,mode:'Standalone',runner:'Lens Studio Simulator',
        unity:'6000.7.1f1',errors:0,usage:{entered:20},checkpoints:[lines.at(-1),'60 frames | 52 objects'],
        comparison:{revision,paths:'1'.repeat(64),...compareStrands(data),
            captureSha256:createHash('sha256').update(bytes).digest('hex')}};
    assert.equal(verifyStrands(record,bytes).close,50);
    // Even a complete, correctly hashed capture cannot establish job
    // behavior if culling prevented one side from writing any transforms.
    for(const frameStart of [0,source.length]){
        const still=Buffer.from(data);
        for(let i=1;i<25;i++)still.copy(still,frameStart+8+i*60,frameStart+8,frameStart+64);
        const frozen=gzipSync(still);
        const comparison={...record.comparison,...compareStrands(still),
            captureSha256:createHash('sha256').update(frozen).digest('hex')};
        assert.throws(()=>verifyStrands({...record,comparison},frozen),/did not move/);
    }
    const tampered=Buffer.from(data);
    tampered.writeFloatLE(.4,8);
    const altered=gzipSync(tampered);
    assert.throws(()=>verifyStrands(record,altered));
    const drift={...record.comparison,...compareStrands(tampered),
        captureSha256:createHash('sha256').update(altered).digest('hex')};
    assert.throws(()=>verifyStrands({...record,comparison:drift},altered),/pose exceeded/);
    for(const stamp of [{signatureVerified:false},{packageBytes:25000001},{errors:1},
        {usage:{entered:0}},{checkpoints:[]},{packageId:'dev.polyspecs.tests.neckaim'},
        {comparison:{...record.comparison,late:0}}])
        assert.throws(()=>verifyStrands({...record,...stamp},bytes));
});
