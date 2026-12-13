import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene,polyMath,play} from '../tools/runtime.mjs';
const {v2}=polyMath();
const demo='../Validation/Fixtures/substep';
const ref=JSON.parse(readFileSync('Validation/Fixtures/substep/reference.json','utf8'));

test('Compiled manual stepping checks survive variable render rates',()=>{
    for(const rate of [15,24,30,60,90,120]){
        const a=play(demo);
        a.tick(rate,1/rate);
        assert.equal(a.script('TimeStepProbe').checks,11);
        assert.deepEqual(a.messages,[['substep.result','11']]);
        assert.deepEqual(a.logs,[]);
        assert(Math.abs(a.state.find('Motor').p.x-.024-ref.linear)<.00001);
        assert(Math.abs(a.state.find('Motor').body.angle-ref.angular)<.00001);
    }
});

test('81 Unity timing cases preserve force, target, substep count and dropped time',()=>{
    assert.equal(ref.rows.length,81);
    for(const [mode,rate,dt,...expected] of ref.rows){
        const s=play(demo).state,settings=s.physics.simulation;
        Object.assign(settings,{simulationMode:mode,minSubStepFPS:rate,maxSubStepCount:3,useSubStepping:true});
        const w=s.find('Weight'),m=s.find('Motor'),d=s.find('Slider');
        const body=n=>s.component(n,'Rigidbody2D');
        s.call('Rigidbody2D','AddForce',body(m),[v2(10,0),0]);
        s.call('Rigidbody2D','MovePositionAndRotation',body(d),[v2(1,6),45]);
        assert(s.physics.simulate(dt));
        const actual=[settings.subStepCount,settings.subStepLostTime,w.p.y,w.body.velocity.y,
            m.p.x,m.body.velocity.x,d.p.x,d.body.angle];
        for(const [i,value] of expected.entries())
            assert(Math.abs(value-actual[i])<1e-5,[mode,rate,dt,i,actual[i],value].join(' '));
    }
});

test('The optional contact refresh applies to intermediate substeps',()=>{
    for(const useSubStepContacts of [false,true]){
        const settings={simulationMode:2,useSubStepping:true,useSubStepContacts,minSubStepFPS:50,maxSubStepCount:3};
        for(const [x,coast,full] of [[.9,.9916,.9916],[1.05,.75,.9925],[1.15,.85,.9768],[1.25,.95,.95]]){
            const s=polyScene({v:1,world2D:settings,nodes:[
                {id:1,p:[x,0,0],body:{d2:true,gravity:0,initialVelocity:[-5,0]},shapes:[{d2:true}]},
                {id:2,shapes:[{d2:true}]}
            ]},[]);
            assert(s.physics.simulate(.06));
            assert(Math.abs(s.map[1].p.x-(useSubStepContacts?full:coast))<.0001);
            assert.equal(s.physics.pairs2D().length,+(x<(useSubStepContacts?1.2:1)));
        }
    }
});
