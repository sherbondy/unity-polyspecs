import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script,createContext} from 'node:vm';
import {play} from '../tools/runtime.mjs';
import {available,openDriver} from '../tools/compare-native.mjs';

test('Port Shift has a passive layout preview when the panel cannot load the native library',()=>{
    const frames=[];
    const app=play('port-shift',new Map(),{layoutOnly:true,sync:s=>frames.push(s.world(s.find('Hook')).p.y)});
    assert.equal(app.doc.world3D.required,true);
    assert.equal(app.doc.joints3D,true);
    const game=app.script('PortShift');
    assert.equal(game.hinge.$joint3D.connectedBody,game.trolley);
    assert.ok(!game.latch);
    assert.equal(app.state.physics.world3D,null);
    app.tick(60);assert.equal(app.state.time.frameCount,0);
    assert.equal(frames.length,1);
    assert.equal(app.messages.length,0);
    assert.equal(app.audio.length,0);
});
test('Port Shift recovers from a ray miss, lands three loads and resets via a hand poke', {
    skip:!available&&'Build the optional host driver to run the crane controls'
},()=>{
    const fixture=new Script(readFileSync('Validation/Interop/PortTrace.js','utf8')+'\n;polyExtension.beforeTick');
    const native=openDriver();
    for(const hz of [15,24,30,60,90,120]){
        const logs=[];
        const before=fixture.runInContext(createContext({print:line=>logs.push(line)}));
        const app=play('port-shift',new Map(),{native}),s=app.state,g=app.script('PortShift');
        try{
            let directed=false,expected=0;
            for(let t=0;t<24*hz&&!logs.at(-1)?.endsWith(' PASS');t++){
                before(s,packet=>s.spatial.update(packet));
                app.tick(1,1/hz);
                if(g.aligned&&!g.falling&&!g.loading){
                    directed=true;
                    assert.equal(s.call('Renderer','get_sharedMaterial',g.arrow,[]),g.ready);
                }
                if(g.count>expected){
                    assert.equal(g.count,expected+1);
                    expected++;
                }
            }
            assert.ok(directed);
            assert.equal(expected,3,hz+' Hz');
            assert.equal(logs.length,4);
            assert.match(logs.at(-1),/3 dock contacts, poke reset PASS$/);
            assert.equal(g.attempts,0);assert.equal(g.count,0);
            assert.ok(g.latch&&!g.latch.$dead&&g.cargo.$node.active);
            assert.deepEqual(app.logs,[]);
        }finally{s.physics.world3D.close()}
    }
});

test('A tilt across the gap scores by the first simulation step, independent of dock callback order',{
    skip:!available&&'Build the optional host driver to run the crane controls'
},()=>{
    const native=openDriver();
    for(const [fixedSteps,expected] of [[117,0],[118,1],[133,1],[134,1],[135,1]]){
        const app=play('port-shift',new Map(),{native}),s=app.state,g=app.script('PortShift');
        try{
            app.tick(fixedSteps-1,.02);
            const press=s.world(g.release.$node).p;
            s.spatial.update({slot:0,x:.5,y:.5,held:true,ray:[0,0,-2.15,press.x,press.y,press.z+2.15]});
            // Unity's captured release frame ends before the next step.
            // The real-time test above also covers steps in the input frame.
            const latch=g.latch;
            app.tick(1,0);
            assert(latch.$dead);
            assert.equal(g.attempts,1);
            const original=s.hook,contacts=[];
            s.hook=(node,name,args)=>{
                if(node===g.cargo.$node&&name==='OnCollisionEnter')contacts.push([s.time.frameCount,g.docks.indexOf(args[0].collider)]);
                return original(node,name,args);
            };
            for(let i=0;i<20&&!g.loading;i++)app.tick(1,.02);
            assert.equal(contacts.length,2,'Expected a contact with each of two docks');
            assert.equal(contacts[0][0],contacts[1][0]);
            assert.deepEqual(contacts.map(row=>row[1]).sort(),[0,1]);
            assert.equal(g.count,expected,'after step '+fixedSteps);
            assert.equal(g.attempts,1);
            assert.deepEqual(app.logs,[]);
        }finally{s.physics.world3D.close()}
    }
});
