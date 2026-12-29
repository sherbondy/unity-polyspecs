import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath,polyForward} from '../tools/runtime.mjs';

const M=polyMath(),black=[0,0,0,1];
const near=(x,y)=>assert(Math.abs(x-y)<.00001,x+' versus '+y);
function fixture(){
    const coefficients=Array(27).fill(0);
    const a=Array.from({length:27},(_,i)=>(i+1)/27);
    const mat=(id,name)=>({$material:{materialId:id,name,color:[1,1,1,1],
        values:{'@_Rotation':10,'@_Exposure':2,'@_Tint':[.5,.5,.5,1]}}});
    const sky=mat(0,'Horizon'),other=mat(1,'Storm');
    const illumination={coefficients,ambientMode:0,ambientIntensity:1,reflectionIntensity:1,
        ambientSkyColor:black,ambientGroundColor:black,ambientEquatorColor:black,
        subtractiveShadowColor:black,fog:{color:black},skybox:sky,
        skies:{0:{texture:'clouds',span:18,probe:a,rotation:10,exposure:2,tint:[.5,.5,.5,1]},
            1:{texture:'rain',span:18,probe:coefficients}}};
    const s=polyScene({v:1,dt:.02,types:{},camera:1,illumination,nodes:[
        {id:1,camera:true,tag:'MainCamera'},
        {id:2,camera:true,skybox:{enabled:true,material:other}}]},[]);
    const global=(key,...args)=>s.call('RenderSettings',key,null,args);
    const camera=s.map[2],item=camera.components.Skybox;
    const field=(op,...args)=>s.call('Skybox',op,item,args);
    const update=()=>s.call('DynamicGI','UpdateEnvironment',null,[]);
    const capture=node=>s.harmonics.environment(node);
    return {s,camera,item,field,capture,global,update,a};
}

test('camera overrides pick their own sky while the global material controls diffuse lighting',()=>{
    const {s,camera,item,field,capture,global,update}=fixture();
    const storm=field('get_material'),sky=global('get_skybox');
    assert.equal(capture(camera).texture,'rain');
    assert.equal(capture(s.map[1]).texture,'clouds');
    assert.equal(storm.name,'Storm');
    s.call('Behaviour','set_enabled',item,[0]);
    assert.equal(capture(camera).texture,'clouds');
    s.call('Behaviour','set_enabled',item,[1]);
    field('set_material',null);
    assert.equal(capture(camera).texture,'clouds');
    field('set_material',storm);
    update();
    assert.equal(global('get_ambientProbe').shr0,0);
    s.tick(.02);
    near(global('get_ambientProbe').shr0,1/27);
    global('set_skybox',storm);update();s.tick(.02);
    assert.equal(global('get_ambientProbe').shr0,0);
    global('set_skybox',null);
    assert.equal(capture(s.map[1]),null);
    assert.equal(capture(camera).texture,'rain');
    global('set_skybox',sky);
    assert.equal(capture(s.map[1]).texture,'clouds');
    s.call('Object','Destroy',null,[item]);s.tick(.02);
    assert.equal(capture(camera).texture,'clouds');
    assert.equal(camera.components.Skybox,undefined);
    const next=s.call('GameObject','AddComponent',camera.components.GameObject,[],'Skybox');
    assert.notEqual(next,item);
    s.call('Skybox','set_material',next,[storm]);
    assert.equal(capture(camera).texture,'rain');
});

test('sky clones, rotation and exposure transform the angular lighting polynomial together',()=>{
    const {s,capture,global,update,a}=fixture();
    const original=global('get_skybox');
    const sky=s.visual.asset(original,true);
    global('set_skybox',sky);
    const delta=73*Math.PI/180;
    s.call('Material','SetFloat',sky,['_Rotation',83]);
    s.call('Material','SetFloat',sky,['_Exposure',3]);
    const env=capture(s.map[1]);
    near(env.yaw,delta);near(env.gain[0],1.5);
    assert.equal(s.call('Material','GetFloat',original,['_Exposure']),2);
    update();s.tick(.02);
    const p=global('get_ambientProbe');
    const unit=M.unit,points=[M.v(1,0,0),M.v(0,0,1),M.v(0,1,0),unit(M.v(.12,-.75,.41)),unit(M.v(-1,.11,.44))];
    for(const {x,y,z} of points){
        const X=x*Math.cos(delta)+z*Math.sin(delta),Z=z*Math.cos(delta)-x*Math.sin(delta);
        const evalAt=(x,y,z,q)=>q[0]+y*q[1]+z*q[2]+x*q[3]+x*y*q[4]+y*z*q[5]+(3*z*z-1)*q[6]+z*x*q[7]+(x*x-y*y)*q[8];
        for(let i=0;i<3;i++){
            const expected=1.5*evalAt(X,y,Z,a.slice(i*9,i*9+9));
            near(evalAt(x,y,z,Array.from({length:9},(_,j)=>p['sh'+'rgb'[i]+j])),expected);
        }
    }
});

test('an environment refresh is scoped to the scene that issued it',()=>{
    const {s,global,update}=fixture();
    const a={entry:{}},b={entry:{}};
    s.harmonics.use(a);update();
    s.harmonics.use(b);s.tick(.02);
    assert.equal(global('get_ambientProbe').shr0,0);
    s.harmonics.use(a);
    near(global('get_ambientProbe').shr0,1/27);
    global('set_skybox',s.visual.asset({name:'Other',color:black},true));
    assert.throws(update,/exported sky/);
});

test('URP fixed exposure is opt-in and binds stops as a linear multiplier',()=>{
    const ev='Rendering.Universal.ExposureVolume';
    const illumination={ambientMode:0,ambientIntensity:1,reflectionIntensity:1,coefficients:Array(27).fill(0),
        ambientSkyColor:[0,0,0,1],ambientEquatorColor:[0,0,0,1],ambientGroundColor:[0,0,0,1],subtractiveShadowColor:[0,0,0,1],fog:{color:[0,0,0,1]}};
    const s=polyScene({v:1,dt:.02,types:{},camera:1,illumination,post:{fixedExposure:true,components:{[ev]:{active:true,$keys:['fixedExposure'],
        fixedExposure:{$type:'Rendering.FloatParameter',value:3,overrideState:true}}}},nodes:[
        {id:1,camera:true,tag:'MainCamera'},{id:2}]},[]);
    const n=s.map[1];
    s.post.camera(n);
    assert.equal(n.projection.fixedExposure,3);
    assert.equal(s.post.probeExposure(s.map[2]),3);
    const q=M.q,identity={column0:q(1,0,0,0),column1:q(0,1,0,0),column2:q(0,0,1,0),column3:q(0,0,0,1)};
    const surface=enabled=>polyForward(M,{limit:0,sky:s.harmonics.sky,fixedExposure:enabled},q);
    const panel=surface(true),off=surface(false),item={},pass={},plain={};
    panel.begin(s,identity);panel.apply(s,item,pass,s.map[2],true);
    near(pass.sceneExposure.x,1/8);
    n.projection.fixedExposure=-2;
    panel.begin(s,identity);panel.apply(s,item,pass,s.map[2],false);
    near(pass.sceneExposure.x,4);
    off.begin(s,identity);off.apply(s,{},plain,s.map[2],true);
    assert.equal(plain.sceneExposure,undefined);
});
