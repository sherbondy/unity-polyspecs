import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play,polyScreenMapping} from '../tools/runtime.mjs';

const trace=readFileSync('Validation/Interop/WingTrace.js','utf8');
test('Glasswing maps two hand rays and direct tips to independent touches and all five matches',()=>{
    for(const fps of [15,24,30,60,90,120]){
        const app=play('glasswing'),s=app.state,d=app.doc;
        assert.ok(Math.abs(d.screenWidth-30)<.001);assert.equal(d.screenDistance,56);
        assert.equal(d.aspect,1.6);assert.equal(d.pointerOnly,true);
        assert.equal(d.touches,true);
        const mapping=polyScreenMapping(d.aspect,d.screenDistance,d.screenWidth,d.screenPoke);
        const submit=data=>{
            const hit=mapping.pointer(data);
            s.spatial.update(hit?{...data,...hit}:{slot:data.slot,cancel:true});
        };
        const log=[];
        const step=runInNewContext(trace+';polyExtension.beforeTick',{print:m=>log.push(m)});
        for(let i=0;i<1100&&!log.length;i++){
            step(s,submit);
            app.tick(1,1/fps);
        }
        assert.match(log.at(-1)||'',/five blooms and reset PASS/,fps+' Hz');
    }
});

test('A second contact cannot steal a wing and a canceled button does not restart a flight',()=>{
    const app=play('glasswing'),s=app.state,g=app.script('Glasswing');
    const hold=(source,x,y,held=true,cancel=false)=>{
        assert.ok(s.contacts.sample(source,.5+x/9.6,.5+y/6,held,+held,cancel));
        app.tick();
    };
    app.tick(3);
    const origin={...g.points[0]};
    hold(1,-2,1);
    assert.ok(g.owners[0]);
    hold(2,-3.5,0);
    assert.equal(g.owners[0],1);assert.ok(Math.abs(g.points[0].x+2)<.001);
    hold(1,-2,1,false,true);
    assert.deepEqual({...g.points[0]},origin);
    hold(2,-3.1,.5);assert.equal(g.owners[0],0);
    hold(2,-3.1,.5,false);
    hold(3,-2.3,.25);
    hold(4,3.8,2.46);
    assert.ok(g.owners[0]&&g.resetId);
    hold(4,3.8,2.46,false,true);
    assert.equal(g.resetId,0);assert.equal(g.owners[0],3);
    hold(5,3.8,2.46);
    hold(5,3.8,2.46,false);
    assert.deepEqual({...g.points[0]},origin);
    assert.equal(g.owners[0],0);
    hold(3,-2.3,.25,false);
    app.tick(2);
    assert.deepEqual({...g.points[0]},origin);
});

test('Disabling panel poke blocks a fingertip when the far ray misses',()=>{
    const {aspect,screenDistance:z,screenWidth:w}=play('glasswing').doc;
    const plain=polyScreenMapping(aspect,z,w,false),poke=polyScreenMapping(aspect,z,w,true);
    for(const distance of [2,.2,2.7]){
        const joints=Array(182).fill(0);
        joints[70]=w/4;joints[72]=z-distance;joints[76]=1;
        const d={slot:1,joints,mask:1<<10,held:false,ray:[0,0,0,1,0,0]};
        assert.equal(plain.pointer(d),null);
        const hit=poke.pointer(d);
        assert.ok(hit.direct);assert.equal(hit.x,.75);assert.equal(hit.held,distance===.2);
    }
    assert.ok(plain.pointer({slot:1,held:true,ray:[0,0,0,0,0,1]}).held);
});
