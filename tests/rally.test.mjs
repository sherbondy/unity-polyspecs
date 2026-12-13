import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script,createContext} from 'node:vm';
import {play} from '../tools/runtime.mjs';

test('Dusk Rally uses XRI rays and fingertip press through overshoot, reverse, parking, win and reset',()=>{
    const fixture=new Script(readFileSync('Validation/Interop/RallyTrace.js','utf8')+'\n;polyExtension.beforeTick');
    for(const hz of [15,24,30,60,90,120]){
        const logs=[],store=new Map();
        const before=fixture.runInContext(createContext({print:line=>logs.push(line)}));
        const app=play('dusk-rally',store),s=app.state,g=app.script('DuskRally');
        let moving=false;
        for(let frame=0;frame<24*hz&&!logs.at(-1)?.endsWith(' PASS');frame++){
            before(s,packet=>s.spatial.update(packet));
            app.tick(1,1/hz);
            if(g.direction&&Math.abs(g.front.$node.body.angular.z)>5)moving=true;
        }
        assert.ok(moving);
        assert.equal(logs.length,4);
        assert.match(logs.at(-1),/reverse, 3 stops, poke reset PASS$/);
        assert.equal(g.station,0);
        assert.equal(g.direction,0);
        assert.ok(g.best>0&&g.best<220);
        assert.deepEqual(app.logs,[]);
        const next=play('dusk-rally',store);
        next.tick();
        const reload=next.script('DuskRally');
        assert.equal(reload.best,g.best);
        assert.match(reload.prompt.$node.label.text,/Best/);
    }
});

test('Loaded and instantiated courses follow their own Unity suspension and contact references',()=>{
    for(const copy of [false,true]){
        const app=play('dusk-rally'),s=app.state;
        let g=app.script('DuskRally');
        const ref=JSON.parse(readFileSync('Validation/rally'+(copy?'-clone':'')+'-unity.json'));
        assert.equal(app.doc.dt,ref.dt);
        if(copy){
            s.enable(g.$node,false);
            const clone=s.duplicate(g.$node,[]);
            s.enable(clone,true);
            g=clone.scripts.find(c=>c.$type.endsWith('.DuskRally'));
        }
        app.tick(ref.settle-1,.02);
        const button=s.world(g.drive.$node).p;
        const aim=held=>s.spatial.update({slot:0,x:.5,y:.5,held,ray:[0,0,-18,button.x,button.y,button.z+18]});
        aim(true);
        for(const [i,row] of ref.forward.entries()){
            if(i)app.tick(1,.02);
            if(i===1)aim(false);
            for(const name of ['chassis','front','rear']){
                const p=s.world(g[name].$node).p;
                const d=Math.hypot(p.x-row[name].x,p.y-row[name].y);
                assert.ok(d<.00005,name+' '+i+' drifted by '+d);
                if(name!=='chassis')
                    assert.equal(!!s.call('Rigidbody2D','IsTouching',g[name],[g.road]),row[name+'Touch']);
            }
        }
    }
});

test('Cloning an assembly keeps live joint settings, remaps the wheels and clears queued motion',()=>{
    const app=play('dusk-rally'),s=app.state,g=app.script('DuskRally');
    app.tick(4);
    const a=g.chassis,rig=s.map[a.$node.parent];
    const set=(key,v)=>s.call('Rigidbody2D','set_'+key,a,[v]);
    set('linearVelocity',{x:1,y:2});set('angularVelocity',31);
    set('centerOfMass',{x:.03,y:.06});set('mass',1.375);
    set('inertia',.044);set('linearDamping',.31);
    set('totalForce',{x:1,y:-5});
    for(const c of [g.frontAxle,g.rearAxle])
        s.call('WheelJoint2D','set_motor',c,[{...c.$joint.motor,motorSpeed:316.8}]);
    s.enable(rig,false);
    const duplicate=s.duplicate(rig,[]);
    s.enable(duplicate,true);
    const node=s.nodes.find(n=>n.parent===duplicate.id&&n.name==='Chassis');
    assert.ok(node);
    const b=node.body;
    assert.equal(b.mass,1.375);
    assert.equal(b.drag,.31);
    assert.equal(b.velocity.x,0);
    assert.equal(b.angular.z,0);
    assert.ok(!b.totalForce&&!b.customCom&&!b.customInertia);
    assert.equal(node.joints2D.length,2);
    for(const c of node.joints2D){
        assert.equal(c.$joint.motor.motorSpeed,316.8);
        assert.equal(c.$joint.connectedBody.$node.parent,duplicate.id);
    }
    app.tick(1,.02);
    assert.ok(Math.abs(b.inertia-.1888924)<.00001,b.inertia);
    assert.ok(Math.abs(b.com.y-.015)<.00001);
});
