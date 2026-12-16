import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import test from 'node:test';
import {play} from '../tools/runtime.mjs';
import {confirmCloth,replayCloth,compareCloth,clothBlocks,clothFrames} from '../tools/cloth-traces.mjs';

const fixture=key=>'../Validation/Fixtures/cloth/'+key;
const proof=rate=>JSON.parse(readFileSync('Validation/simulator/cloth-'+rate+'.json'));
const modulePath=resolve(process.env.POLYSPECS_CLOTH_DRIVER||'.work/cloth-sdk/host/cloth_driver.node');
const native=existsSync(modulePath)?createRequire(import.meta.url)(modulePath):null;

test('The six documentation replays reconstruct every measured distance and peak sample',()=>{
    const record=proof('50'),sheets=clothFrames(record);
    assert.equal(sheets.length,6);
    for(const [id,buffer] of sheets.entries()){
        const row=record.cloth.rows[id];
        assert.equal(buffer.length,18*143*110);
        let peak=0,sum=0,sample=-1;
        for(let j=0;j<143*110;j++){
            const at=j*18;
            const mm=1000*Math.hypot(...[0,1,2].map(k=>buffer.readFloatLE(at+4*k)-buffer.readInt16LE(at+12+2*k)/32767));
            sum+=mm;
            if(mm>peak){peak=mm;sample=j}
        }
        assert.equal(+peak.toFixed(7),row.peakMm);
        assert.equal(+(sum/row.positions).toFixed(7),row.meanMm);
        assert.equal(Math.floor(sample/143)+1,row.peakFrame);
        assert.equal(sample%143,row.peakVertex);
    }
});

for(const rate of ['50','30','60','90','api']){
    test('Signed Cloth '+rate+' comparison retains the Unity inputs and the native module identities',()=>{
        const p=proof(rate);
        confirmCloth(p,rate);
        for(const update of [{signatureVerified:false},{warningCount:1},{packageId:'example'},
            {label:'cloth'},{cloth:{...p.cloth,positions:0}},{sources:{}}])
            assert.throws(()=>confirmCloth({...p,...update},rate));
        if(rate==='api')p.cloth.peakValueError=.1;
        else p.cloth.rows[2].peakMm=10-p.cloth.quantizationMm+.001;
        assert.throws(()=>confirmCloth(p,rate));
    });
}
test('Cloth evidence rejects dropped frames, extra data, stale inputs and a moved pin',()=>{
    const [r,m]=replayCloth('50');
    assert.throws(()=>compareCloth('50',r,m.subarray(0,-2)));
    assert.throws(()=>compareCloth('50',r.subarray(8),m));
    assert.throws(()=>compareCloth('30',r,m));
    assert.throws(()=>compareCloth('50',r,Buffer.concat([m,Buffer.alloc(2)])));
    const changed=Buffer.from(m);
    changed.writeInt16LE(0,0);
    assert.throws(()=>compareCloth('50',r,changed),/Pin drift/);
    const chunk='Fabric 1 0 '+m.subarray(0,384).toString('base64');
    assert.throws(()=>clothBlocks('50',[chunk,chunk]),/repeated/);
    assert.throws(()=>clothBlocks('50',[chunk+'!']));
    const [ra,ma]=replayCloth('api');
    const nan=Buffer.from(ma);
    nan.writeFloatLE(NaN,nan.length-4);
    assert.throws(()=>compareCloth('api',ra,nan),/Non-finite/);
});

test('Cloth scenes require a working native module and reject a failed upload',()=>{
    assert.throws(()=>play(fixture('50')).tick(),/native module/);
    assert.throws(()=>play(fixture('50'),new Map(),{openCloth:()=>()=>-5}).tick(),/rejected/);
});

function meshFrame(state,i){
    const raw=Buffer.alloc(143*6*6*2);
    let p=0;
    for(let id=0;id<6;id++){
        const n=state.find('Sheet '+id);
        assert.equal(n.scripts[0].step,i);
        const points=state.fabric.deform(n.cloth.$fabric,0,new Float32Array(143*8));
        for(const k of [0,3])for(let j=k;j<points.length;j+=8)for(let a=0;a<3;a++){
            const value=Math.round((a===2?-32767:32767)*points[j+a]);
            assert(Number.isInteger(value));
            raw.writeInt16LE(value,p);p+=2;
        }
    }
    assert.equal(p,raw.length);
    return raw;
}
function apiFrame(state,i){
    const trial=state.find('Client').scripts[0];
    assert.equal(trial.step,i);
    const data=[state.call('Cloth','get_enabled',trial.cloth,[])];
    for(const p of state.call('Cloth','get_vertices',trial.cloth,[]))data.push(p.x,p.y,p.z);
    if(i===110)data.push(...trial.samples.slice(0,trial.count));
    const bytes=Buffer.alloc(data.length*4);
    data.forEach((v,j)=>bytes.writeFloatLE(v,j*4));
    return bytes;
}
for(const key of ['50','api']){
    test('Replay '+key+' through the compiled game, native cloth solver and mesh mapping against Metal',
        {skip:!native&&'Build Native~/build-cloth.py with --targets host and --node-include'},()=>{
        const {state,tick,logs}=play(fixture(key),new Map(),{openCloth:native.openCloth});
        const frames=[];
        for(let i=1;i<=110;i++){
            tick(1,Math.fround(.02));
            frames.push(key==='api'?apiFrame(state,i):meshFrame(state,i));
        }
        assert.equal(state.exceptionCount,0);
        assert.deepEqual(logs,[]);
        const [reference]=replayCloth(key);
        const result=compareCloth(key,reference,Buffer.concat(frames));
        assert.equal(result.referenceSha256,proof(key).cloth.referenceSha256);
        if(key==='50')assert(result.rows.every(row=>row.peakMm+result.quantizationMm<10));
        else assert.equal(result.values,490);
    });
}
