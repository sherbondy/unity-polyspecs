import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {Script,createContext} from 'node:vm';
import test from 'node:test';
import {play} from '../tools/runtime.mjs';

const driver=resolve(process.env.POLYSPECS_CLOTH_DRIVER||'.work/cloth-sdk/host/cloth_driver.node');
const bridge=existsSync(driver)?createRequire(import.meta.url)(driver):null;
const native={skip:!bridge&&'Build the NvCloth test driver first'};

test('Wind Chimes layout remains passive without a solver',()=>{
    const {tick,state,script}=play('wind-chimes',new Map(),{layoutOnly:true});
    const g=script('WindChimes'),p={...g.bead.$node.p};
    tick(90);
    assert.equal(g.count,0);
    assert.equal(state.time.frameCount,0);
    assert.deepEqual({...g.bead.$node.p},p);
    assert.throws(()=>play('wind-chimes').tick(),/native module/);
});

test('Wind Chimes runs the release program with native cloth, ray selection, direct touch and tracking loss',native,()=>{
    const hook=new Script(readFileSync('Validation/Interop/ChimeTrace.js','utf8')+';polyExtension.beforeTick');
    for(const rate of [15,24,30,45,50,60,72,90,120,0]){
        const results=[];
        const before=hook.runInContext(createContext({print:t=>results.push(t)}));
        const {tick,state:s,logs,script}=play('wind-chimes',new Map(),{openCloth:bridge.openCloth});
        const g=script('WindChimes');
        let hits=0,peak=0;
        const steps=[1/90,1/60,1/24,1/30,.125,1/60,1/90,1/45];
        for(let i=0;i<22*120&&!results.at(-1)?.endsWith(' PASS');i++){
            before(s,packet=>s.spatial.update(packet));
            tick(1,rate?1/rate:steps[i%steps.length]);
            assert.equal(g.silk.stiffnessFrequency,240);
            const p=g.bead.$node.p;
            assert(Number.isFinite(p.x+p.y+p.z));
            peak=Math.max(peak,Math.abs(p.x));
            if(g.count>hits){
                assert.equal(g.count,hits+1);
                const ring=g.rings[[0,2,1][hits]].$node.p;
                assert(Math.hypot(p.x-ring.x,p.y-ring.y)<.075);
                hits++;
            }
        }
        assert.deepEqual(results.slice(0,3),[1,2,3].map(n=>'[PolySpecs] Wind Chimes bell '+n+'/3'));
        assert.match(results.at(-1),/3 cloth contacts, ray, calm and poke reset PASS$/);
        assert.equal(hits,3);assert(peak>.33&&peak<.61);
        assert.equal(g.count,0);
        assert.equal(Number(g.complete),0);
        assert.equal(s.exceptionCount,0);
        assert.deepEqual(logs,[]);
    }
});

test('Wind controls cannot score without actual cloth motion',native,()=>{
    const {tick,state:s,script}=play('wind-chimes',new Map(),{openCloth:bridge.openCloth});
    const g=script('WindChimes');
    tick(4);
    s.call('Cloth','set_enabled',g.silk,[false]);
    const p=s.world(g.left.$node).p;
    for(let i=0;i<180;i++){
        s.spatial.update({slot:1,x:.5,y:.5,held:i>=2&&i<8,ray:[0,0,-2.15,p.x,p.y,p.z+2.15]});
        tick();
    }
    assert.equal(g.direction,-1);
    assert.equal(g.count,0);
    assert.equal(g.contact,0);
    s.call('Cloth','set_enabled',g.silk,[true]);
    tick(160);
    assert.equal(g.count,1);
    assert.equal(s.exceptionCount,0);
});
