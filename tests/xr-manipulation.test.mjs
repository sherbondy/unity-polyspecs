import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath} from '../tools/runtime.mjs';

const {v,v2,len,sub,vec,rotate}=polyMath();
const rows=JSON.parse(readFileSync('Validation/Fixtures/manipulation/reference.json'));
function sample(){
    const {state:s,tick}=play('../Validation/Fixtures/manipulation');
    const p=s.find('Right ray').pointer,c=s.find('Cube'),events=[];
    s.adapter.haptic=(...args)=>{events.push(args);return true};
    function frame(dt=1/60,trigger=1){
        s.actions.setController(2,{trigger});
        s.spatial.update({slot:2,x:.5,y:.5,held:!!trigger,ray:[0,0,0,0,0,1]});tick(1,dt);
    }
    frame(1/60,0);frame();assert.equal(p.selected,c.target);
    return {s,p,c,events,frame};
}
test('400 directions and one-handed scaling steps agree with XRRayInteractor and XRGeneralGrabTransformer',()=>{
    let distance=0,angle=0,scaled,aimed;
    for(const row of rows){
        if(row.i===0){
            scaled=sample();aimed=sample();scaled.p.scaleToggle=true;
        }
        aimed.p.directionalManipulationInput.manualValue=vec(row.axis);
        aimed.s.turn(aimed.s.find('Heading'),vec(row.basis));
        aimed.frame(1/row.hz);
        for(const axis of [v(0,0,1),v(0,1,0)])
            angle=Math.max(angle,len(sub(rotate(aimed.p.pose.rotation,axis),rotate(vec(row.rotation),axis))));
        scaled.p.scaleOverTimeInput.manualValue=v2(0,row.delta);
        scaled.frame(1/row.hz);
        distance=Math.max(distance,len(sub(scaled.c.s,vec(row.size))));
    }
    assert.equal(rows.length,400);
    assert(angle<2e-5,String(angle));assert(distance<2e-5,String(distance));
});
test('attach rotation and translation integrate over time, clamp at the hand and stop on release',()=>{
    const {p,c,events,frame}=sample();
    p.rotateMode=0;
    p.rotateManipulationInput={inputSourceMode:4,manualValue:v2(1,0)};
    p.translateManipulationInput.manualValue=v2(0,.5);
    const z=p.pose.position.z;
    for(let i=0;i<36;i++)frame();
    assert(len(sub(rotate(p.pose.rotation,v(0,0,1)),v(1,0,0)))<1e-5);
    assert(Math.abs(p.pose.position.z-z-.6)<1e-5);
    p.translateManipulationInput.manualValue=v2(0,-1);
    for(let i=0;i<60;i++)frame();
    assert(len(p.pose.position)<1e-5);
    frame(1/60,0);assert.equal(p.selected,null);assert.equal(c.target.selectors.length,0);
    assert.equal(p.adjustment,null);assert.deepEqual(events,[[2,.4,.15,120],[2,.2,.12,80]]);
});
