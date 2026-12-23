import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {gunzipSync,gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {compareSentry,decodeSentry,readSentry,verifySentry} from '../tools/sentry-measures.mjs';

const read=file=>readFileSync(new URL('../Validation/'+file,import.meta.url));
const proof=JSON.parse(read('simulator/sentry.json'));
const archive=read('sentry.bin.gz'),capture=gunzipSync(archive);
const stride=19*4,total=360*stride;
const offsets={moves:2,presses:3,shots:6,active:7,wave:9,x:11,stick:14,muzzle:16};

test('The original VR scene starts a wave and fires two bursts with controller input',()=>{
    const result=verifySentry(proof,archive);
    assert.equal(result.frames,360);
    for(const actor of [result.player,result.simulator]){
        assert.deepEqual([actor.moves,actor.down,actor.up],[1,2,2]);
        assert.deepEqual(actor.shotFrames,[146,162,178,194,244,260,276,292]);
        assert.deepEqual(actor.transitions,[[1,1],[99,2]]);
        assert.equal(actor.firstEnemy,99);
        assert.equal(actor.firstWave,99);
        assert.equal(actor.enemies,12);
        assert(Math.abs(actor.travel-2)<0.001);
    }
    assert.equal(proof.label,'sentry');
    assert.equal(proof.mode,'Standalone');
    assert(proof.checkpoints.includes('Sentry | 360 controller samples'));
    assert(result.fps>0&&result.p95>0);
    assert.equal(read('Runtime/SentryTrial.cs').includes('input.ARSetFire()'),true);
});

test('A one-frame firing delay fails even with the same final shot count and a new digest',()=>{
    const data=Buffer.from(capture);
    data.writeInt32LE(0,total+145*stride+4*offsets.shots);
    const other=compareSentry(data);
    assert.deepEqual(other.diff,{shots:1});
    assert.equal(other.simulator.shots,other.player.shots);
    const bytes=gzipSync(data);
    const comparison={...proof.comparison,...other,captureSha256:createHash('sha256').update(bytes).digest('hex')};
    assert.throws(()=>verifySentry({...proof,comparison},bytes));
});

test('Both event streams, each pose, wave and every timing interval are required',()=>{
    for(const [field,index] of Object.entries(offsets)){
        const altered=Buffer.from(capture);
        const at=total+201*stride+index*4;
        if(index>=10)altered.writeFloatLE(altered.readFloatLE(at)+0.1,at);
        else altered.writeInt32LE(altered.readInt32LE(at)+1,at);
        const bytes=gzipSync(altered);
        assert.throws(()=>{
            const comparison={...proof.comparison,...compareSentry(altered),
                captureSha256:createHash('sha256').update(bytes).digest('hex')};
            verifySentry({...proof,comparison},bytes);
        },field);
    }
    assert.throws(()=>decodeSentry(capture.subarray(0,total-1)));
    const incomplete=Buffer.from(capture);
    incomplete.writeUInt32LE(0,2*total);
    assert.throws(()=>compareSentry(incomplete));
    assert.throws(()=>readSentry(['Sentry | 360 controller samples']));
    assert.throws(()=>verifySentry({...proof,signatureVerified:false},archive));
});
