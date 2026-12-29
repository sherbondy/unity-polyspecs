import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const type='XR.Interaction.Toolkit.UI.TrackedDeviceGraphicRaycaster';
const {v}=polyMath();
function lab(){
    const scene={v:1,xr:{hands:true},ui:true,uiRays:true,layout:true,canvasApi:true,
        graphicMeshes:true,queries2D:true,camera:1,aspect:1.5,types:{$factory:{[type]:'native'}},
        nodes:[
            {id:1,camera:true,p:[0,0,-2],projection:{ortho:false,size:5,fov:60,near:.01,far:80,mask:-1}},
            {id:2,name:'Popup',p:[0,0,1]},
            {id:3,parent:2,layer:5,name:'Graphic',kind:'UI.Image',rect:[-.5,-.5,1,1],visible:true,
                ui:{size:[1,1],ray:true}},
            {id:4,p:[0,0,.3],layer:7,shapes:[{kind:'BoxCollider',size:[1,1,.1],center:[0,0,0],enabled:true,trigger:true}]},
            {id:5,p:[0,0,.5],layer:8,shapes:[{kind:'BoxCollider2D',d2:true,size:[1,1,0],center:[0,0,0],enabled:true}]}
        ]};
    const s=polyScene(scene,[]);
    const owner=s.map[2],caster=s.call('GameObject','AddComponent',owner.components.GameObject,[type]);
    const call=(name,...args)=>s.call(type,name,caster,args);
    const ray=(reverse=false)=>s.ui.hit({origin:v(0,0,reverse?2:0),direction:v(0,0,reverse?-1:1)},null,3,1<<5,true);
    return {s,owner,caster,call,ray};
}
test('runtime tracked graphic raycasters retain canvas, settings, mask and enable state across cloning',()=>{
    const {s,caster,call,owner,ray}=lab();
    assert.equal(s.component(owner,'EventSystems.BaseRaycaster'),caster);
    assert.ok(s.component(owner,'Canvas'));
    assert.equal(call('get_eventCamera'),s.map[1].components.Camera);
    assert.equal(call('get_blockingMask'),-1);
    assert.equal(call('get_raycastTriggerInteraction'),1);
    assert.equal(call('get_ignoreReversedGraphics'),0);
    assert.equal(ray().caster,caster);
    assert.equal(ray(true).n,s.map[3]);
    call('set_ignoreReversedGraphics',1);
    assert.equal(ray(true),null);
    assert.equal(ray().n,s.map[3]);
    s.call('Behaviour','set_enabled',caster,[false]);
    assert.equal(ray(),null);
    call('set_blockingMask',1<<8);
    const copy=s.duplicate(owner,[]);
    assert.notEqual(copy.raycaster,caster);
    assert.equal(copy.raycaster.ignoreReversedGraphics,true);
    assert.equal(copy.raycaster.blockingMask,1<<8);
    assert.equal(copy.raycaster.$enabled,false);
});

test('tracked ray occlusion tests use the caster mask and the selected trigger policy',()=>{
    const {s,call,ray}=lab();
    assert.equal(ray().n,s.map[3]);
    call('set_checkFor3DOcclusion',1);
    assert.equal(ray().n,s.map[3]);
    call('set_raycastTriggerInteraction',2);
    assert.equal(ray(),null);
    call('set_blockingMask',1<<8);
    assert.equal(ray().n,s.map[3]);
    call('set_checkFor2DOcclusion',1);
    assert.equal(ray(),null);
    call('set_checkFor3DOcclusion',0);
    call('set_blockingMask',1<<7);
    assert.equal(ray().n,s.map[3]);
});

test('tracked event ray paths append Unity results with cumulative distances and the original module',()=>{
    const {s,caster,call}=lab();
    const out=[];
    const data={layerMask:1<<5,rayPoints:[v(-1,0,0),v(0,0,0),v(0,0,2)]};
    call('Raycast',{position:{x:320,y:240}},out);
    assert.equal(out.length,0);
    call('Raycast',data,out);
    assert.equal(data.rayHitIndex,2);
    assert.equal(out.length,1);
    assert.equal(out[0].gameObject,s.map[3].components.GameObject);
    assert.equal(out[0].module,caster);
    assert.equal(out[0].distance,2);
    assert.equal(out[0].worldPosition.z,1);
    data.layerMask=1;
    call('Raycast',data,out);
    assert.equal(out.length,1);
});

test('tracked device press and drag resolve the world-space camera for a uGUI slider',()=>{
    const s=polyScene({v:1,xr:{hands:true},ui:true,uiRays:true,layout:true,canvasApi:true,
        navigation:true,graphicMeshes:true,camera:1,aspect:1.5,nodes:[
            {id:1,camera:true,p:[0,0,-2],projection:{ortho:false,size:5,fov:60,near:.01,far:80,mask:-1}},
            {id:2,p:[0,0,1],trackedRaycaster:true,ui:{canvas:true,size:[3,3],enabled:true},rect:[-1.5,-1.5,3,3]},
            {id:3,parent:2,name:'Slider',p:[0,-.75,0],kind:'UI.Image',rect:[-1,-.25,2,.5],visible:true,
                ui:{size:[2,.5],ray:true,control:{type:'UI.Slider',min:0,max:1,value:.5,handle:4,
                    direction:0,track:3,events:{onValueChanged:[]}}}},
            {id:4,parent:3,kind:'UI.Image',rect:[-.05,-.25,.1,.5],ui:{ray:false}}
        ]},[]);
    const slider=s.map[3].control,cam=s.map[1].components.Camera;
    const type='EventSystems.PointerEventData';
    const data=s.call(type,'.ctor',null,[null]);
    const position=x=>s.call('Camera','WorldToScreenPoint',cam,[v(x,-.75,1)]);
    data.position=position(-.5);
    data.pointerCurrentRaycast=data.pointerPressRaycast={module:s.map[2].raycaster,screenPosition:data.position};
    assert.equal(s.call(type,'get_pressEventCamera',data,[]),cam);
    assert.equal(s.call(type,'get_enterEventCamera',data,[]),cam);
    s.ui.execute(slider,'OnPointerDown',data);
    assert.ok(Math.abs(slider.value-.25)<1e-5);
    data.position=position(.5);
    s.ui.execute(slider,'OnDrag',data);
    assert.ok(Math.abs(slider.value-.75)<1e-5);
    s.ui.execute(slider,'OnPointerUp',data);
    assert.equal(slider.pointerDown,false);
});
