import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const near=(v,w)=>assert.ok(Math.abs(v-w)<.0003,v+' expected '+w);
function screens({prefab=false,measured=false,scaler=true}={}){
    const view={scale:100,offset:[0,0,0],rotation:[0,0,0,1],origin:[0,0,-1],dt:.02,aspect:16/9,fov:40,ortho:0};
    const start={...view,index:0,camera:1,name:'Lobby',path:'Assets/Lobby.unity'};
    const game={...view,index:1,camera:2,name:'Court',path:'Assets/Court.unity'};
    const w=measured?1440:0,h=measured?1080:0,edge=measured?.5:0;
    const scene=prefab?0:1;
    const panel={id:3,scene,name:'Overlay',prefab,overlay:true,screenCanvas:[w,h],rect:[-w/2,-h/2,w,h],
        ui:{canvas:true,enabled:true,screen:true,pivot:[edge,edge],size:[w,h],anchor:[0,0],
            scaler:scaler?{enabled:true,uiScaleMode:1,referenceResolution:[1920,1080],matchWidthOrHeight:1}:null}};
    const corner={id:4,scene,name:'Back',prefab,parent:3,p:[15-w/2,-15+h/2,0],rect:[0,-60,160,60],
        ui:{pivot:[0,1],size:[160,60],anchor:[15,-15],anchorMin:[0,1],anchorMax:[0,1]}};
    const strip={id:5,scene,name:'Hud',prefab,parent:3,p:[0,h/2-32,0],rect:[(40-w)/2,-32,w-40,64],
        ui:{pivot:[.5,.5],size:[-40,64],anchor:[0,-32],anchorMin:[0,1],anchorMax:[1,1]}};
    const inset={id:6,scene,name:'Clock',prefab,parent:5,p:[w/2-30,0,0],rect:[-56,-12,56,24],
        ui:{pivot:[1,.5],size:[56,24],anchor:[-10,0],anchorMin:[1,.5],anchorMax:[1,.5]}};
    const nodes=[{id:1,scene:0,camera:true},{id:2,scene:1,camera:true},panel,corner,strip,inset];
    return polyScene({...start,v:1,nodes,types:{},scenes:[start,game],viewportWidth:640,screenWidth:30,
        ui:true,canvasApi:true,layout:true,display:true},[]);
}
function validate(s,n,width,height,unit){
    const [back,hud]=s.childNodes(n),clock=s.childNodes(hud)[0];
    near(n.rect[0],-width/2);near(n.rect[1],-height/2);
    near(n.rect[2],width);near(n.rect[3],height);
    near(back.p.x,15-width/2);near(back.p.y,height/2-15);
    near(hud.p.y,height/2-32);near(hud.rect[2],width-40);
    near(clock.p.x,width/2-30);
    const point=s.call('Transform','get_position',back.components.Transform,[]);
    near(point.x,15*unit);near(point.y,360-15*unit);
}
test('Later scenes resolve corner anchors and nested stretch against the active aspect before interaction',()=>{
    for(const additive of [0,1])for(const measured of [false,true]){
        const s=screens({measured});
        const op=s.call('SceneManagement.SceneManager','LoadSceneAsync',null,['Court',additive]);
        s.tick(.02);s.tick(.02);
        assert.equal(op.isDone,1);
        validate(s,s.map[3],1920,1080,1/3);
        s.tick(.02);
        validate(s,s.map[3],1920,1080,1/3);
    }
});
test('A later unmeasured screen without a scaler uses display pixels and retains top-left offsets',()=>{
    const s=screens({scaler:false});
    s.call('SceneManagement.SceneManager','LoadScene',null,['Court',0]);
    s.tick(.02);s.tick(.02);
    validate(s,s.map[3],640,360,1);
});
test('Instantiating an undriven screen prefab scales its whole subtree and preserves its source',()=>{
    const s=screens({prefab:true});
    const copy=s.duplicate(s.map[3],[]);
    s.tick(.02);
    validate(s,copy,1920,1080,1/3);
    assert.equal(s.map[3].rect[2],0);
    assert.equal(s.map[4].p.x,15);
});
