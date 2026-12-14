import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play} from '../tools/runtime.mjs';
import {hand} from '../tools/hands.mjs';

const trace=readFileSync('Validation/Interop/UpdraftTrace.js','utf8')+';polyExtension.beforeTick';

test('Updraft supports simultaneous ray and poke input across uneven frame times without sampling a release build',()=>{
    for(const rate of [15,30,60,90,120,0]){
        let calls=0;
        const {state:s,script,tick,logs}=play('updraft',new Map(),{nanos:()=>++calls});
        const result=[],g=script('Updraft'),view=s.find('Main Camera');
        const before=runInNewContext(trace,{print:t=>result.push(t)},{timeout:2000});
        const visible=name=>s.levels.accepts(s.find(name+' envelope'),view);
        let near=0,far=0;
        for(let frame=0;frame<1400&&!result.length;frame++){
            before(s,h=>s.spatial.update(h));
            tick(1,1/(rate||[15,24,40,90][frame%4]));
            const a=visible('Stitched'),b=visible('Distant');
            assert.notEqual(a,b);
            if(a)near++;if(b)far++;
            assert.ok(g.balloon.$node.s.x>0);
        }
        assert.equal(result.length,1,rate+' Hz');
        assert.match(result[0],/3 deliveries PASS/);
        assert.ok(near>5&&far>5);
        assert.equal(calls,0);
        assert.equal(s.host.finish,null);
        assert.deepEqual(logs,[]);
    }
});

function mount(){
    const {state:s,script,tick}=play('updraft');
    const g=script('Updraft'),node=s.find('Heading'),pointer=s.find('Right pointer').pointer;
    tick(3);
    const point=(x,y,held)=>{
        const p=s.world(node).p;
        const r=[p.x+x,p.y+y,p.z-.052+2.15],d=Math.hypot(...r);
        s.spatial.update(hand(2,.25,-.65,-1.5,held,{ray:[0,0,-2.15,...r.map(v=>v/d)]}));
        tick();
    };
    point(0,.11,false);
    point(0,.11,true);
    point(.11,.06,true);
    assert.equal(pointer.selected,g.heading);
    assert.equal(g.heading.value,4);
    return {s,tick,point,pointer,control:g.heading,node};
}

test('Lost tracking, disable and destroy all roll back a custom XRI dial and release both lists',()=>{
    for(const how of ['lost','disabled','destroy','immediate']){
        const {s,control,tick,pointer,node}=mount();
        switch(how){
            case 'lost':s.spatial.update({slot:2,cancel:true});tick();break;
            case 'disabled':s.call('Behaviour','set_enabled',control,[0]);break;
            case 'destroy':s.destroyObject(control);break;
            case 'immediate':s.destroyObject(control,true);break;
        }
        assert.equal(control.value,2,how);
        assert.equal(control.selectors.length,0);
        assert.equal(control.hovers.length,0);
        assert.equal(pointer.selected,null);
        assert.equal(pointer.hovered,null);
        tick(8);
        if(how==='destroy'||how==='immediate'){
            assert.equal(node.target,null);
            assert.ok(!node.dead&&s.find("Heading")===node);
            assert.equal(node.scripts.includes(control),false);
            assert.equal(s.component(node,'XR.Interaction.Toolkit.Interactables.XRBaseInteractable'),null);
        }
    }
});

test('A ray can cross outside the original collider while a notch is held',()=>{
    const {control,pointer,point,tick}=mount();
    point(-.44,.2,true);
    assert.equal(control.value,0);
    assert.equal(pointer.selected,control);
    point(-.44,.2,false);tick(15);
    assert.equal(control.value,0);
    assert.equal(control.pressure,0);
    assert.equal(pointer.selected,null);
});
