import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play,loadExample} from '../tools/runtime.mjs';

const fixture='../Validation/Fixtures/responses';
test('XRI state providers, material tint, scale tween, persistent callbacks and receiver swap at six rates',()=>{
    const code=readFileSync('Validation/Interop/ResponseTrace.js','utf8');
    for(const rate of [15,24,30,60,90,120]){
        const app=play(fixture),s=app.state,lines=[];
        const before=runInNewContext(code+'\n;polyExtension.beforeTick',{print:value=>lines.push(value)});
        for(let i=0;i<320&&!lines.length;i++){
            before(s,frame=>s.spatial.update(frame));
            app.tick(1,1/rate);
        }
        assert.match(lines[0]||'',/XRI feedback PASS/,rate+' Hz');
    }
});
test('Receiver interpolation preserves unrelated property block data and respects ignored hover',()=>{
    const app=play(fixture),s=app.state,probe=app.script('ResponseProbe');
    const p=probe.$node.parts[0];
    const sample=()=>{s.spatial.update({slot:2,x:.5,y:.5,ray:[0,0,-2,0,0,1],held:false});app.tick()};
    app.tick(2);
    s.visual.property(p,'_Metallic',.87);
    probe.source.ignoreHoverEvents=true;
    sample();assert.equal(probe.targetState,1);assert.equal(probe.pointerState,2);
    probe.source.ignoreHoverEvents=false;
    sample();
    assert.equal(probe.targetState,2);
    assert.ok(p.color.g>0&&p.color.g<1&&p.color.b>0);
    assert.ok(probe.amount>1&&probe.amount<1.25);
    assert.equal(p.metallic,.87);
    for(let i=0;i<24;i++)sample();
    assert.equal(p.color.g,1);
    assert.equal(probe.amount,1.25);
});
test('Toggling a receiver restores its original captured uniform scale',()=>{
    const app=play(fixture),s=app.state,probe=app.script('ResponseProbe');
    app.tick(2);
    const receiver=probe.$node.responses.find(c=>c.role==='scale');
    for(let i=0;i<28;i++){
        s.spatial.update({slot:2,x:.5,y:.5,ray:[0,0,-2,0,0,1],held:false});
        receiver.$enabled=i<20||i>23;
        app.tick();
    }
    assert.ok(Math.abs(probe.$node.s.x-.45)<1e-5);
});

test('feedback routes transition cues once and suppresses select-to-hover repeats without playing any clips',()=>{
    const sample=loadExample(fixture);
    const n=sample.doc.nodes.find(node=>node.name==='Press');
    n.sound={enabled:true,volume:1};
    n.responses.find(r=>r.role==='target').clickAnimationDuration=0;
    const states=Array.from({length:7},(_,i)=>['in'+i,'out'+i]);
    n.responses.push({type:'XR.Interaction.Toolkit.AffordanceSystem.Receiver.Audio.AudioAffordanceReceiver',role:'sound',enabled:true,
        audioSource:{$id:n.id,kind:'AudioSource'},affordanceStateProvider:n.responses.find(r=>r.role==='color').affordanceStateProvider,states});
    const {state:s,tick,audio}=play(null,new Map(),{},sample);
    const aim=(x,held=false)=>{s.spatial.update({slot:2,x:.5,y:.5,held,ray:[x,0,-2,0,0,1]});tick(2)};
    aim(1);aim(0);aim(0,true);aim(0,true);aim(0);aim(1);
    assert.deepEqual(audio.map(msg=>msg[1]),['out0','in1','out1','in2','out2','in4','out2','in1']);
});
