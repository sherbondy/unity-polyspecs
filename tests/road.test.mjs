import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play} from '../tools/runtime.mjs';

const demo='../Validation/Fixtures/road';
const ref=JSON.parse(readFileSync('Validation/Fixtures/road/reference.json','utf8'));

test('Road trial runs C# with angular-only motors, live suspension, capsule and adjacent endpoints',()=>{
    for(const rate of [15,24,30,60,90,120]){
        const a=play(demo);
        a.tick(rate*2,1/rate);
        assert.equal(a.script('RoadProbe').checks,10);
        assert.equal(ref.checks,10);
        assert.deepEqual(a.messages,[['road.result','10']]);
        assert.deepEqual(a.logs,[]);
    }
});

test('600 Unity poses during contact, motor reversal and position unlock',()=>{
    const a=play(demo),s=a.state,q=a.script('RoadProbe');
    const nodes=ref.names.map(name=>s.find(name));
    assert.equal(nodes.length*ref.rows.length,600);
    for(const row of ref.rows){
        a.tick(1,row.step===1?.0001:.02);
        assert.equal(q.steps,row.step);
        for(let i=0;i<nodes.length;i++){
            const n=nodes[i],pos=s.world(n).p,[x,y,z]=row.poses[i];
            const tolerance=n.name==='Free pivot'?.005:.0005;
            assert(Math.hypot(pos.x-x,pos.y-y)<tolerance,n.name+' position '+row.step);
            assert(Math.abs(n.body.angle-z)<.1,n.name+' rotation '+row.step);
        }
        if(row.step<=30){
            const locked=nodes[0];
            assert.equal(locked.body.velocity.x,0);assert.equal(locked.body.velocity.y,0);
            assert(locked.p.y>0);
        }
        assert(Math.abs(q.locked.$joint.reactionTorque-row.torque)<.001);
        assert.equal(q.free.$joint.reactionForce.x,0);
        assert.equal(q.free.$joint.reactionForce.y,0);
        assert(Math.abs(q.front.$joint.jointTranslation-row.suspension)<.0005);
        assert(Math.abs(nodes[2].body.mass-row.rollerMass)<1e-6);
        assert(Math.abs(nodes[2].body.inertia-row.rollerInertia)<1e-6);
    }
});
