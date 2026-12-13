import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play} from '../tools/runtime.mjs';

const demo='../Validation/Fixtures/impact';
const ref=JSON.parse(readFileSync('Validation/Fixtures/impact/reference.json','utf8'));

test('Collision policy refilters stationary pairs and preserves the two impact callbacks',()=>{
    for(const rate of [15,24,30,60,90,120]){
        const a=play(demo);
        a.tick(rate,1/rate);
        const q=a.script('ContactRulesProbe');
        assert.equal(q.checks,17);
        assert.equal(q.discrete.enters,1);
        assert.equal(q.continuous.enters,1);
        assert.deepEqual(a.messages,[['impact.result','17']]);
        assert.deepEqual(a.logs,[]);
    }
});

test('Each filter change and 21 Unity contact records, including a second impact within one step',()=>{
    const a=play(demo),s=a.state,q=a.script('ContactRulesProbe');
    let samples=0;
    for(const row of ref){
        a.tick(1,row.step===1?.0001:.02);
        assert.equal(q.checks,row.checks);
        assert.equal(!!s.call('Collider2D','IsTouching',q.sensor,[q.block]),row.touch);
        for(const label of ['Continuous','Discrete']){
            const hits=[],body=s.component(s.find(label),'Rigidbody2D');
            const count=s.call('Rigidbody2D','GetContacts',body,[hits],null,null,1);
            assert.equal(count>0,!!row[label]);
            if(!count)continue;
            samples++;
            const h=hits[0];
            assert.equal(h.otherRigidbody,body);
            const actual=[h.point.x,h.point.y,h.normal.x,h.normal.y,h.relativeVelocity.x,h.relativeVelocity.y,
                h.separation,h.normalImpulse,h.tangentImpulse,h.friction,h.bounciness];
            for(const [i,value] of row[label].entries())
                assert(Math.abs(value-actual[i])<.00001,label+' step '+row.step+' column '+i);
        }
    }
    assert.equal(samples,21);
});

test('Pair exceptions expire on GameObject deactivation and layer matrices stay independent',()=>{
    const a=play(demo),s=a.state,{sensor,block}=a.script('ContactRulesProbe');
    const p=(name,...args)=>s.call('Physics2D',name,null,args);
    const can=()=>!!s.call('Collider2D','CanContact',sensor,[block]);
    assert(can());
    p('IgnoreCollision',block,sensor);
    assert(!can());
    assert(p('GetIgnoreCollision',sensor,block));
    s.enable(sensor.$node,false);
    assert(!can());
    s.enable(sensor.$node,true);
    assert(can());
    assert(!p('GetIgnoreCollision',sensor,block));
    p('SetLayerCollisionMask',8,1<<31);
    assert(p('GetIgnoreLayerCollision',9,8));
    assert(!p('GetIgnoreLayerCollision',31,8));
    assert(!s.call('Physics','GetIgnoreLayerCollision',null,[8,9]));
    assert(!can());
    s.call('Rigidbody2D','set_includeLayers',s.component(sensor.$node,'Rigidbody2D'),[1<<9]);
    assert(can());
});
