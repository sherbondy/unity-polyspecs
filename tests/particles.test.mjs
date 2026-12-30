import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath,polyScene} from '../tools/runtime.mjs';
const ref=JSON.parse(readFileSync('Validation/Fixtures/particles/reference.json'));
const fixture=()=>play('../Validation/Fixtures/particles');
const {v}=polyMath();

test('120 frames of bursts and continuous emission compared to Unity ParticleSystem.Simulate',()=>{
    const {state:s,tick,script}=fixture();
    const p=script('ParticleProbe'),pulse=s.find('Pulse'),stream=s.find('Current');
    const details=JSON.parse(readFileSync('Validation/Fixtures/particles/particle-age.json'));
    assert.equal(details.length,120);
    assert.equal(ref.length,details.length);
    for(const sample of ref){
        tick();
        // Update reads the last simulation result. The mesh sees this frame's simulation.
        assert.equal(p.count,ref[sample.frame-2]?.pulse??0,'Update '+sample.frame);
        assert.equal(pulse.fx.items.length,sample.pulse,'burst frame '+sample.frame);
        const d=details[sample.frame-1];
        assert.deepEqual([d.frame,d.pulse,d.stream],[sample.frame,sample.pulse,sample.stream]);
        assert.equal(stream.fx.items.length,d.stream,'rate emission frame '+sample.frame);
        assert.equal(d.streamAges.length,d.stream);
        for(const [i,current] of stream.fx.items.entries()){
            const seconds=current.life-current.age;
            assert(Math.abs(seconds-d.streamAges[i])<1e-6,'stream age at '+sample.frame+' particle '+i);
        }
        const geo=s.particles.geometry(pulse);
        if(!sample.pulse){assert.equal(geo.size,0);continue}
        const part=[...geo.values()][0];
        assert.equal(part.vertices.length,48*sample.pulse);
        assert.equal(part.indices.length,6*sample.pulse);
        assert(part.vertices.every(Number.isFinite));
        const particle=pulse.fx.items[0];
        assert(Math.abs(particle.life-particle.age-d.remaining)<1e-6);
        // Vertex color follows the same byte quantization as GetCurrentColor.
        // Match every alpha from Unity exactly, including rounding at ties.
        assert.equal(d.alpha,Math.round(255*(1-.75*sample.frame/42)));
        assert(Math.abs(part.vertices[11]-d.alpha/255)<1e-7,'burst alpha at '+sample.frame);
    }
    assert.equal(p.callbacks,1);
    assert.equal(p.playing,0);
});

test('Stop, clear, pause, children, manual emission, module controls and renderer visibility are distinct',()=>{
    const {state:s,tick}=fixture(),n=s.find('Current');
    const call=(key,...args)=>s.call('ParticleSystem',key,n.fx.c,args);
    const main=call('get_main'),em=call('get_emission');
    tick(8);
    assert.equal(call('get_particleCount'),2);
    call('Pause');tick(20);assert.equal(call('get_particleCount'),2);assert.equal(call('get_isPaused'),1);
    call('Play');tick(10);assert.equal(call('get_particleCount'),6);
    s.call('ParticleSystem+EmissionModule','set_enabled',em,[0]);tick(10);
    assert.equal(call('get_particleCount'),6);
    s.call('Renderer','set_enabled',s.component(n,'Renderer'),[0]);assert.equal(n.visible,false);
    s.call('ParticleSystem+MainModule','set_maxParticles',main,[8]);
    call('Emit',200);
    assert.equal(call('get_particleCount'),8);
    call('Stop',true,0);
    assert.equal(call('IsAlive'),0);
    const child=s.find('Pulse');
    s.detach(child,n,true);
    call('Play',true);tick();
    assert.equal(child.fx.items.length,10);
    call('Clear',false);assert.equal(child.fx.items.length,10);
    call('Stop',true,0);assert.equal(child.fx.items.length,0);
});
test('Live positions and RGBA drive a single atlas batch without resimulating host particles',()=>{
    const root=fixture().doc.nodes.find(n=>n.name==='Mint');
    const particles={...root.particles,live:[],tiles:[2,1],frame:.5,cycles:1};
    const s=polyScene({v:1,particles:true,nodes:[{...root,id:1,particles}]},[]);
    const n=s.map[1];
    const row=[.1,.2,0,.16,.12,0,255,128,0,160,.2,.3,42];
    s.particles.live(n,[row,row.slice()]);
    s.tick(.02);
    const parts=s.particles.geometry(n,v(1),v(0,1));
    assert.equal(parts.size,1);
    const {vertices,indices}=[...parts.values()][0];
    assert.equal(vertices.length,96);assert.equal(indices.length,12);
    assert(Math.abs(vertices[0]-.02)<1e-6);
    assert.equal(vertices[6],.5);
    assert.deepEqual(Array.from(vertices.slice(8,12)),[1,128/255,0,160/255]);
    assert.throws(()=>s.particles.live(n,[[]]),/Bad live particle/);
    s.particles.live(n,[]);assert.equal(s.particles.geometry(n).size,0);
});
