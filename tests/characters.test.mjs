import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath,polyScene} from '../tools/runtime.mjs';

const M=polyMath(),{v,vec,ar,len,sub}=M;
test('CharacterController step, descent, wall slide and landing reproduce Unity with the configured skin',()=>{
    const trace=JSON.parse(readFileSync('Validation/Fixtures/capsules/reference.json'));
    const app=play('../Validation/Fixtures/capsules'),s=app.state,p=app.script('CapsuleProbe');
    let max=0;
    for(const frame of trace){
        app.tick();
        const residual=len(sub(p.$node.p,vec(frame.p)));
        max=Math.max(max,residual);
        assert.equal(p.body.collisionFlags,frame.flags);
        assert.equal(!!s.call('CharacterController','get_isGrounded',p.body,[]),frame.isGrounded);
    }
    assert.ok(max<.0001,String(max));
    assert.deepEqual([p.grounded,p.walls,p.flags,p.lastSurface],[4,1,5,'Floor']);
    assert.equal(p.count,5);assert.ok(p.hits>=5);
    assert.deepEqual(app.logs,['PolySpecs swept controller PASS']);
});

function setup(nodes=[],cfg={}){
    const s=polyScene({v:1,characters:true,nodes:[
        {id:1,shapes:[{kind:'CharacterController',capsule:1,size:[.5,1.8,.5],center:[0,.9,0],skinWidth:.01,...cfg}]},
        ...nodes]},[]);
    const c=s.map[1].character;
    s.tick(.02);
    return {s,c,call:(name,...args)=>s.call('CharacterController',name,c,args)};
}
test('Controller sweeps ignore triggers and disabled obstacles and stop at a thin ceiling',()=>{
    const {c,call}=setup([{id:2,p:[0,2,0],shapes:[{size:[5,.02,5],trigger:true}]},
        {id:3,p:[0,3,0],shapes:[{size:[5,.02,5],enabled:false}]},
        {id:4,p:[0,4,0],shapes:[{size:[5,.02,5]}]}]);
    assert.equal(call('Move',v(0,12,0)),2);
    assert.ok(Math.abs(c.$node.p.y-2.18)<.0001);
    assert.equal(call('get_isGrounded'),0);
    call('set_minMoveDistance',.05);
    call('Move',v(.02,0,0));
    assert.equal(c.$node.p.x,0);
});
test('SimpleMove integrates gravity and ignores vertical velocity, while Move takes a displacement',()=>{
    const {s,c,call}=setup([{id:2,p:[0,-1.1,0],shapes:[{size:[20,.2,20]}]}]);
    call('Move',v(.1,0,0));
    assert.equal(ar(c.$node.p).join(),'0.1,0,0');
    call('SimpleMove',v(1,400,0));
    assert.ok(c.$node.p.y<0);
    for(let i=0;i<40;i++){s.tick(.02);call('SimpleMove',v(1,400,0))}
    assert.equal(call('get_isGrounded'),1);
    assert.ok(Math.abs(c.$node.p.y+.99)<.0001);
    assert.ok(Math.abs(c.$node.p.x-.48)<.0002);
    assert.ok(Math.abs(call('get_velocity').x-1)<.001);
});
test('SimpleMove holds launch speed in free fall and changes direction once supported, as measured in Play Mode',()=>{
    const {samples}=JSON.parse(readFileSync('Validation/character-clock.json','utf8'));
    assert.equal(samples.length,149);
    for(let j=0;j<4;j++){
        const {s,c,call}=setup([{id:2,p:[0,j===0?-1.1:-.1,0],shapes:[{size:[20,.2,20]}]}]);
        if(j>=2)s.move(c.$node,v(0,.4,0));
        if(j===3)s.gravity=v(2,-4,1);
        if(j===0)call('Move',v(.1,0,0));
        for(const row of samples.filter(item=>item.scenario===j)){
            s.tick(row.dt);
            if(j===1&&row.frame===5)call('Move',v(0,.7,0));
            const result=call('SimpleMove',v(row.inputX,row.inputY,0));
            assert.equal(!!result,row.grounded);
            assert(len(sub(c.$node.p,row.position))<.00004,'position '+j+' '+row.frame);
            assert(len(sub(c.velocity,row.velocity))<.002,'velocity '+j+' '+row.frame);
        }
    }
});
test('Unwalkable ledges, convex round obstacles and layer masks constrain motion independently',()=>{
    const {s,c,call}=setup([{id:2,p:[0,.3,1],shapes:[{size:[1,.6,.3]}]},
        {id:3,p:[1,1,0],shapes:[{sphere:true,size:[.5,.5,.5]}]},
        {id:4,p:[0,1,-.9],layer:2,shapes:[{size:[8,3,.01]}]}]);
    assert.equal(call('Move',v(0,0,6)),1);
    assert.ok(c.$node.p.z<.59&&Math.abs(c.$node.p.y)<.0001);
    s.move(c.$node,v());
    assert.equal(call('Move',v(9)),1);
    assert.ok(Math.abs(c.$node.p.x-.49)<.0001);
    s.doc.matrix=[~(1<<2)];
    assert.equal(call('Move',v(0,0,-5)),0);
    assert.equal(c.$node.p.z,-5);
});
