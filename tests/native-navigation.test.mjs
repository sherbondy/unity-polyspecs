import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {navigationFixture} from '../tools/navigation-motion.mjs';

const modulePath=resolve(process.env.POLYSPECS_NAV_DRIVER||'.work/nav-sdk/host/nav_driver.node');
const native=existsSync(modulePath)?createRequire(import.meta.url)(modulePath):null;
const withDriver={skip:!native&&'Run Native~/build-navigation.py with --targets host and --node-include'};

for(const [key,count,calls] of [['bake',133,4],['sources',149,2]]){
    test('Replay '+key+' against Unity through the same two-buffer Recast interface as Lens Studio',withDriver,()=>{
        const {reference,create}=navigationFixture(key);
        let builds=0;
        const {state,tick}=create({bakeNavigation:(input,output)=>{
            builds++;
            return native.bake(input,output);
        }});
        const probe=state.find('Probe').scripts[0];
        tick();
        assert.equal(probe.phase,1);
        assert.equal(builds,calls-1);
        tick(3);
        assert.equal(builds,calls);
        assert.equal(probe.phase,2);
        assert.equal(probe.completed,1);
        assert.equal(probe.values.length,count);
        assert.equal(reference.length,count);
        probe.values.forEach((value,i)=>assert.ok(Math.abs(value-reference[i])<.0001,
            key+' value '+i+' got '+value+' expected '+reference[i]));
    });
}

test('An undersized destination reports the required length and leaves the buffer untouched',withDriver,()=>{
    const small=new Float32Array(1).fill(125);
    const valid=new Float32Array([1,.125,.5,2,45,.75,0,64,-4,-1,-4,4,2,4,2,0,
        0,-4,0,-4,-4,0,4,4,0,4,0,-4,0,-4,4,0,4,4,0,-4]);
    const size=native.bake(valid.buffer,small.buffer);
    assert.ok(size>3);
    const out=new Float32Array(size);
    assert.equal(native.bake(valid.buffer,out.buffer),size);
    assert.equal(size,3+out[1]*3+out[2]*4);
    for(const [index,bad] of [[0,2],[1,.00001],[2,65],[3,-1],[4,92],[5,5],[7,4096],[11,99999],[14,1.5],[16,32],[21,NaN]]){
        const packet=valid.slice();
        packet[index]=bad;
        assert.ok(native.bake(packet.buffer,small.buffer)<0,index+' accepted '+bad);
    }
    assert.equal(small[0],125);
});

test('The runtime rejects missing, malformed or inconsistent baking modules',()=>{
    const {create}=navigationFixture('bake');
    for(const adapter of [{},{bakeNavigation:()=>-5},{bakeNavigation:()=>123},{bakeNavigation:()=>NaN}]){
        assert.throws(()=>create(adapter).tick(),/NavMeshBuilder/);
    }
});
