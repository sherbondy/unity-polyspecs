import test from 'node:test';
import {readFileSync} from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {readFlock,compareFlock,verifyFlock,flockViewerData} from '../tools/flock-measures.mjs';

const proof=JSON.parse(readFileSync('Validation/simulator/flock.json'));
const bytes=readFileSync('Validation/flock.bin.gz');
const frames=240,agents=48,stride=12+64*agents,size=frames*stride;
const plain=gunzipSync(bytes,{maxOutputLength:size*2+frames*4});
const sha=b=>createHash('sha256').update(b).digest('hex');

test('an unchanged flock uses both Metal and portable compute results for every steering update',()=>{
    const data=verifyFlock(proof,bytes);
    assert.equal(data.poses,11520);
    assert.notEqual(data.simulatorSha256,data.unitySha256);
    for(const k of ['player','simulator']){
        const {active,close,neighbors,checks,worst}=data[k];
        assert.equal(checks,11472);
        assert(active>0&&close>0&&neighbors>=active&&worst<=1e-4);
    }
    assert(data.fps>0&&data.p95>0&&data.late>=0&&data.late<=frames);
    assert.equal(data.matched===data.poses,data.firstMiss===null);
    const model=flockViewerData(proof,bytes),view=Buffer.from(model.data,'base64');
    assert.equal(model.source,proof.packageSha256);
    assert.equal(view.length,data.poses*50);
    const order=[];
    for(let j=0;j<agents;++j){
        const m=view.subarray(50*j+25,50*j+49);
        const index=plain.subarray(size,size+stride).indexOf(m);
        assert(index>=12&&(index-12)%64===0);
        order.push((index-12)/64);
    }
    assert.equal(new Set(order).size,agents);
    for(let f=0;f<frames;f++)for(let j=0;j<agents;j++){
        for(const [s,i] of [[0,j],[1,order[j]]]){
            const a=s*size+f*stride+12+i*64,b=(f*agents+j)*50+s*25;
            assert(plain.subarray(a,a+24).equals(view.subarray(b,b+24)));
            assert.equal(plain.readInt32LE(a+24),view[b+24]);
        }
    }
});

test('a forged count or steering vector fails after rebuilding hashes and summary stats',()=>{
    for(const [source,field,why] of [[0,24,'Unity'],[1,28,'Simulator']]){
        const raw=Buffer.from(plain),start=source*size+7*stride+12+field;
        if(field===24)raw.writeInt32LE((raw.readInt32LE(start)+1)%agents,start);
        else raw.writeFloatLE(1+raw.readFloatLE(start),start);
        const updated=gzipSync(raw),p=structuredClone(proof);
        Object.assign(p.comparison,compareFlock(raw),{captureSha256:sha(updated)});
        assert.throws(()=>verifyFlock(p,updated),new RegExp(why+' kernel output mismatch'));
    }
});

test('missing frames, bad time samples, broken input and malformed signed evidence are rejected',()=>{
    assert.throws(()=>compareFlock(plain.subarray(4)));
    for(const [at,write] of [[0,0],[size+8,0],[size+12,0x7fc00000],[size*2,0]]){
        const raw=Buffer.from(plain);
        raw.writeUInt32LE(write,at);
        assert.throws(()=>compareFlock(raw));
    }
    for(const change of [{errors:1},{nativeBytes:0},{signatureVerified:false},{packageBytes:25000001},
                         {comparison:{...proof.comparison,late:proof.comparison.late+1}}])
        assert.throws(()=>verifyFlock({...proof,...change},bytes));
    const chunk='Flock data 1 0 '+plain.subarray(size,size+384).toString('base64');
    for(const lines of [[chunk],[chunk,chunk],[chunk.replace('1 0','2 0')],['Flock | 240 frames with 48 agents']])
        assert.throws(()=>readFlock(lines));
});

test('the first split follows a grazing sphere cast past the same ring edge',()=>{
    const rows=flockViewerData(proof,bytes);
    const data=Buffer.from(rows.data,'base64');
    const {agent,frame}=proof.comparison.firstMiss;
    assert.deepEqual([agent,frame],[11,122]);
    // Torus (1), world-space edge common to cooked triangles 925 and 930.
    // Compare the radius against the shortest distance between the finite
    // steering segment and that edge, independently of both physics engines.
    const start=[-7.65633422,7.01245452,-1.33275972],end=[-7.57173594,6.93826375,-1.33275972];
    const diff=(x,y)=>x.map((v,i)=>v-y[i]);
    const dot=(x,y)=>x.reduce((s,v,i)=>s+v*y[i],0);
    const e=diff(end,start);
    function clearance(side){
        const at=((frame-2)*agents+agent)*50+side*25;
        const vec=i=>[0,4,8].map(k=>data.readFloatLE(at+i+k));
        const r=diff(vec(0),start),d=vec(12);
        const a=dot(d,d),b=dot(d,e),c=dot(e,e),u=dot(d,r),v=dot(e,r);
        const t=(b*v-c*u)/(a*c-b*b),s=(a*v-b*u)/(a*c-b*b);
        assert(0<t&&t<5&&0<s&&s<1);
        return Math.hypot(...r.map((x,k)=>x+t*d[k]-s*e[k]))-.27;
    }
    assert(Math.abs(clearance(0)+.00000617)<1e-7);
    assert(Math.abs(clearance(1)-.00033029)<1e-7);
});
