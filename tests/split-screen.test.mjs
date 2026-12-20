import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const {v,rotate,add,scale,sub,len}=polyMath();
function screen(overrides={},more=[]){
    const s=polyScene({v:1,origin:[0,0,0],rotation:[0,0,0,1],scale:100,display:true,
        ui:true,clip:true,styleSheets:true,toolkit:{graphic:{mesh:'unit'},reticle:'dot'},
        camera:1,aspect:2,viewportWidth:1280,screenWidth:60,screenDistance:95,
        canvasApi:true,layout:true,input:[],valueContracts:true,nodes:[
            {id:1,name:'Left',camera:true,p:[-3,0,-5],tag:'MainCamera',projection:{aspect:1,fov:60,rect:[0,0,.5,1],...overrides}},
            {id:2,name:'Right',camera:true,p:[3,0,-5],projection:{aspect:1,fov:50,rect:[.5,0,.5,1],depth:2}},
            {id:3,name:'Inset',camera:true,active:false,p:[1,2,-1],projection:{rect:[.25,.25,.5,.5],depth:3}},
            {id:4,name:'Feed',camera:true,projection:{target:'feed',depth:10}},
            {id:5,name:'Other display',camera:true,projection:{targetDisplay:1,depth:11}},...more
        ]},[]);
    const camera=(id,fn,...args)=>s.call('Camera',fn,s.map[id].components.Camera,args);
    const views=()=>s.cameras.screenViews().map(p=>p.info.hud?'hud':p.n.id);
    const next=()=>s.tick(1/60);
    const on=(id,active)=>s.call('GameObject','SetActive',s.map[id].components.GameObject,[+active]);
    next();
    return {s,camera,next,on,views:()=>Array.from(views())};
}

test('screen windows follow camera depth, availability and normalized half-open hit regions',()=>{
    const {s,camera,on,next,views}=screen();
    const id=(x,y)=>s.cameras.cameraAt(x,y)?.id;
    assert.deepEqual(views(),[1,2]);
    assert.equal(id(.4999,.2),1);assert.equal(id(.5,.5),2);assert.equal(id(1,1),2);
    assert.equal(id(1.1,.5),undefined);
    for(const [x,origin] of [[.25,-3],[.75,3]]){
        const ray=s.cameras.screenRay(x,.5);
        assert.ok(Math.abs(ray.origin.x-origin)<1e-6&&ray.direction.z>.9999);
    }
    on(3,true);next();assert.equal(id(.375,.375),3);assert.deepEqual(views(),[1,2,3]);
    camera(3,'set_depth',-1);assert.equal(id(.375,.375),1);assert.deepEqual(views(),[3,1,2]);
    camera(3,'set_rect',{x:.3,y:.3,width:0,height:.1});
    assert.deepEqual(views(),[1,2]);
    on(1,false);next();
    assert.equal(s.doc.camera,2);assert.equal(id(.125,.5),undefined);
    assert.equal(s.cameras.screenRay(.125,.5),null);
    assert.equal(views().length,1);
});

test('a perspective UI panel fills the physical display across projections, aspect changes and split joins',()=>{
    const ui={id:6,name:'Help',document:{enabled:true,layout:{width:800,height:400,root:{name:'Menu',rect:[0,0,800,400],
        children:[{type:'UIElements.Button',name:'Close',rect:[680,80,40,40],focusable:true}]}}}};
    const {s,camera,next,on,views}=screen({},[ui]);
    const panel=s.map[6].document.panel,b=panel.root.children[0];
    assert.deepEqual(views(),[1,2,'hud']);
    const probe=()=>{
        const c=s.doc.camera;
        const point=s.world(b.node).p;
        const px=camera(c,'WorldToScreenPoint',point);
        assert.ok(Math.abs(px.x/1280-.875)<1e-5&&Math.abs(px.y/640-.75)<1e-5);
        assert.ok(s.world(b.node).s.x>0);
        assert.equal(s.ui.hit(s.cameras.screenRay(.875,.75,true),null,2,-1)?.n,b.node);
        assert.ok(s.cameras.isOverlay(b.node));
        const hud=s.cameras.screenViews().at(-1);
        if(hud.info.hud){
            const m=s.cameras.projection(hud.info);
            const local=sub(point,hud.pose.p);
            const w=m.m33-local.z*m.m32;
            assert.ok(Math.abs((m.m00*local.x-local.z*m.m02+m.m03)/w-.75)<1e-5);
            assert.ok(Math.abs((m.m11*local.y-local.z*m.m12+m.m13)/w-.5)<1e-5);
        }
    };
    probe();
    camera(1,'set_fieldOfView',25);camera(1,'set_nearClipPlane',.8);next();probe();
    camera(1,'set_orthographic',true);camera(1,'set_orthographicSize',2);next();probe();
    on(1,false);next();probe();
    camera(2,'set_rect',{x:0,y:0,width:1,height:1});next();
    assert.deepEqual(views(),[2]);probe();
});

test('camera ray and overlay plane stay inverse for a physical lens shift',()=>{
    const {s,camera}=screen({physical:true,focalLength:20,sensorSize:[36,24],lensShift:[.1,-.18],gateFit:2});
    const n=s.map[1],p=s.cameras.screenPlane(n,.56,true);
    const ray=s.cameras.screenRay(.5,.5,true);
    const eye=s.world(n).p,forward=rotate(p.q,v(0,0,1));
    const z=.56-(ray.origin.z-eye.z);
    const intersection=add(ray.origin,scale(ray.direction,z/ray.direction.z));
    assert.ok(len(sub(intersection,p.p))<1e-5);
    assert.equal(forward.z,1);
    assert.ok(Math.abs(camera(1,'WorldToScreenPoint',p.p).x-640)<.001);
});

test('only the front window contributes clipping and event filters to a shared pointer',()=>{
    const {s,camera,on,next}=screen({mask:27,eventMask:6});
    const ray=()=>s.cameras.screenRay(.4,.5);
    const left=()=>s.cameras.screenRay(.2,.5);
    assert.equal(left().eventMask,2);
    camera(3,'set_cullingMask',13);
    camera(3,'set_eventMask',6);
    camera(3,'set_farClipPlane',8);
    camera(3,'set_nearClipPlane',.75);
    on(3,true);next();
    assert.equal(ray().eventMask,4);
    assert.equal(left().eventMask,2);
    const central=s.cameras.screenRay(.5,.5);
    assert.ok(Math.abs(central.maxDistance-7.25)<1e-5);
    assert.ok(ray().maxDistance>central.maxDistance);
    camera(3,'set_eventMask',0);
    assert.equal(ray().eventMask,0);
    on(3,false);next();
    assert.equal(ray().eventMask,2);
});
