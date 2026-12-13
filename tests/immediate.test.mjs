import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play,polyScreenMapping} from '../tools/runtime.mjs';

const scene='../Validation/Fixtures/immediate';
function panel(adapter={}){
    const app=play(scene,new Map(),adapter),s=app.state,d=s.doc,probe=app.script('ImmediateProbe');
    const board=polyScreenMapping(d.aspect,d.screenDistance,d.screenWidth,d.screenPoke);
    const submit=data=>{
        const p=board.pointer(data);
        s.spatial.update(p?{slot:data.slot,...p,screenDirect:p.direct}:{slot:data.slot,cancel:true});
    };
    return {app,s,probe,board,submit};
}
function hand(gap,x=0,y=0,held=false,slot=2){
    const joints=Array(182).fill(0);
    joints.splice(70,7,x,y,50-gap,0,0,0,1);
    return {slot,mask:1<<10,estimated:0,joints,held,ray:[0,0,0,0,0,1]};
}
test('Generated IMGUI scene accepts two-hand ray, poke and slider input through the physical mapping',()=>{
    for(const hz of [15,24,30,60,90,120]){
        const {app,s,probe,submit}=panel(),lines=[];
        const ext=runInNewContext(readFileSync('Validation/Interop/ImmediateTrace.js','utf8')+';polyExtension',{print:m=>lines.push(m)});
        for(let frame=0;frame<60;frame++){
            ext.beforeTick(s,submit);
            app.tick(1,1/hz);
            if(frame===12){
                assert(s.ui.slots[2].direct);
                assert(s.ui.slots[2].poke);
                assert.equal(s.ui.slots[2].capture.$node.name,'Toggle');
            }
        }
        assert.equal(lines.length,1);assert.match(lines[0],/PASS$/);
        assert.equal(probe.taps,1);assert.equal(probe.changes,6);
        assert.equal(probe.selection,2);assert.equal(probe.show,1);
        assert.equal(s.nodes.length,16);
        probe.guiEnabled=false;app.tick(3);
        assert.equal(s.nodes.filter(n=>n.control).length,0);
        probe.guiEnabled=true;app.tick(2);
        assert.equal(s.nodes.length,16);
    }
});
test('Plane approach, release hysteresis, tracking loss and back-side entry keep presses unambiguous',()=>{
    const screen=polyScreenMapping(16/9,50,32);
    const next=(...args)=>screen.pointer(hand(...args));
    assert.equal(next(-.1).held,false);
    assert.equal(next(.1).held,false);
    assert.equal(next(2).direct,true);
    assert.equal(next(.4).held,true);
    assert.equal(next(.9).held,true);
    assert.equal(next(1.7).held,false);
    assert.equal(next(.3).held,true);
    assert.equal(next(.3,19),null);
    assert.equal(next(.3).held,false);
    next(2);next(.2);
    assert.equal(screen.pointer({...hand(.2),mask:0}),null);
    next(2);next(.2);
    assert.equal(screen.pointer({...hand(.2),estimated:1<<10}),null);
    assert.equal(screen.pointer({...hand(.2),cancel:true}),null);
    assert.equal(next(.2).held,false);
    const far=next(30,0,0,true);
    assert.equal(far.direct,undefined);
    assert.equal(next(1,3,1,true).x,.5);
    assert.equal(next(.3,3,1,false).held,false);
    const rays=polyScreenMapping(16/9,50,32,false);
    rays.pointer(hand(2,2,0));assert.equal(rays.pointer(hand(0,2,0)).held,false);
});
test('Losing or withdrawing a fingertip cancels or commits the observed control exactly once',()=>{
    const {app,s,probe,submit}=panel();
    app.tick(2);
    const aim=gap=>{submit(hand(gap,4.25,2.75));app.tick()};
    aim(2.3);aim(.1);app.tick(3);
    assert.equal(s.ui.slots[2].capture.$node.label.text,'Signal');
    submit({slot:2,cancel:true});app.tick(2);
    assert.equal(probe.taps,0);
    aim(2.3);aim(.1);aim(.7);aim(.1);aim(1.9);
    assert.equal(probe.taps,1);
    aim(2.3);aim(.1);app.state.pause(true);app.state.pause(false);app.tick(2);
    assert.equal(probe.taps,1);
});
test('Text input reuses the single keyboard session and applies the caller length guard',()=>{
    let session;
    const {app,probe,s}=panel({keyboard:data=>{session=data;return {close(){},update(){}}}});
    app.tick(3);app.tap(710/1280,1-525/720);
    assert(session);assert.equal(session.text,'Landing');
    session.change('Pier seven');app.tick(2);
    assert.equal(probe.title,'Pier seven');
    session.change('01234567890123456789012');session.submit();app.tick(3);
    assert.equal(probe.title,'01234567890123456789');
    const field=s.nodes.find(n=>n.control?.edit);
    assert.equal(field.label.text,probe.title);assert.deepEqual(app.logs,[]);
});
test('Two fingers retain independent captures on a world panel with a shifted and resized camera',()=>{
    const {app,s,probe,submit}=panel();
    app.tick(2);
    const camera=s.map[s.doc.camera];
    camera.p.x=20;camera.p.y=4;camera.projection.size=1.6;app.tick(2);
    for(const gap of [3,.2,2]){
        submit(hand(gap,-4.25,2.75,false,1));submit(hand(gap,4.25,2.75));app.tick();
    }
    assert.equal(probe.taps,1);assert.equal(probe.show,1);
});
