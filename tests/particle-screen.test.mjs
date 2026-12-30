import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const {v,sub,len,ar,color,euler}=polyMath();
const near=(a,b,tolerance=2e-6)=>assert.ok(Math.abs(a-b)<=tolerance, a+' vs '+b);
function scene(props={},settings={}){
    const s=polyScene({v:1,camera:2,curves:true,particles:true,particleApi:true,particleTrails:true,
        mutableMeshes:[],types:{},viewHistory:true,targets:{linear:true,z:-.5,w:.5,textureY:-1},...settings,nodes:[
            {id:1,name:'Ray',kind:'ParticleSystemRenderer',parts:[{color:[1,1,1,1],transparent:true}],
             particles:{duration:1,auto:false,delay:0,life:1,speed:0,size:1,spin:0,flip:0,tint:[1,1,1,1],
                gravity:0,speedScale:1,scale:'Hierarchy',capacity:32,seed:12,emitting:false,bursts:[],
                frames:[{texture:null,uv:[0,0,1,1]}],align:'View',mode:'Billboard',...props}},
            {id:2,name:'Pan',kind:'Camera',tag:'MainCamera',p:[0,0,-6],camera:true,projection:{ortho:true,size:2,aspect:2}},
            {id:3,name:'Detail',kind:'Camera',p:[0,0,-4],camera:true,projection:{ortho:false,fov:90,aspect:.5}}
        ]},[]);
    const n=s.map[1],mesh=s.meshes.create('Stream');
    const renderer=(method,...args)=>s.call('ParticleSystemRenderer',method,n.components.ParticleSystemRenderer,args);
    const system=(method,...args)=>s.call('ParticleSystem',method,n.fx.c,args);
    const camera=(id,method,...args)=>s.cameras.call(method,s.map[id],args);
    function emit(size=v(1,1,1),point=v(),velocity=v(1),paint=[128,200,40,96]){
        system('Emit',{$type:'ParticleSystem+EmitParams',position:point,velocity,
            startLifetime:2,startSize3D:size,randomSeed:91,startColor:color(...paint)},1);
    }
    function bake(id=2){
        renderer('BakeMesh',mesh,{$type:'Camera',$node:s.map[id]},0);
        return mesh;
    }
    function dimensions(id=2){
        const {vertices}=bake(id);
        return [len(sub(vertices[1],vertices[0])),len(sub(vertices[3],vertices[0]))];
    }
    return {s,n,renderer,system,camera,emit,bake,dimensions};
}

test('Billboard caps use the selected camera, largest axis and view depth without changing the simulation',()=>{
    const {renderer,system,emit,camera,dimensions,s,n}=scene();
    emit(v(2,1,.5),v(3,0,0));
    renderer('set_maxParticleSize',.125);
    camera(2,'set_orthographicSize',2);camera(2,'set_aspect',2);
    camera(3,'set_fieldOfView',90);camera(3,'set_aspect',.5);
    let [a,b]=dimensions();
    near(a,1);near(b,.5);
    [a,b]=dimensions(3);
    near(a,.5);near(b,.25);
    renderer('set_maxParticleSize',1);
    renderer('set_minParticleSize',.5);
    [a,b]=dimensions();
    near(a,4);near(b,2);
    const data=s.particles.geometry(n).get(null);
    const x=i=>data.vertices[i*12];
    near(Math.abs(x(0)-x(1)),4);
    const buffer=[null];
    assert.equal(system('GetParticles',buffer),1);
    assert.deepEqual(Array.from(ar(buffer[0].startSize3D)),[2,1,.5]);
});

test('Disabling view roll preserves spin and leaves world alignment alone',()=>{
    const {renderer,emit,s,bake}=scene();
    emit();
    s.map[2].q=euler(0,0,120);
    const first=()=>sub(bake().vertices[1],bake().vertices[0]);
    near(first().x,-.5);
    renderer('set_allowRoll',false);
    near(first().x,1);near(first().y,0);
    renderer('set_alignment',1);
    renderer('set_allowRoll',true);
    near(first().x,1);near(first().y,0);
});

test('Motion stretch subtracts camera velocity and keeps a unit flat normal for in-plane motion',()=>{
    const {renderer,emit,s,dimensions,bake}=scene({mode:'Stretch'});
    emit(v(.5,.5,.5),v(),v(2));
    renderer('set_lengthScale',1);
    renderer('set_velocityScale',.5);
    renderer('set_cameraVelocityScale',.25);
    s.time.deltaTime=.25;
    s.cameras.activate(s.map[2],true);
    s.map[2].p=v(1,0,-6);
    s.cameras.commit(s.map[2],false);
    const speed=s.cameras.call('get_velocity',s.map[2],[]).x;
    near(speed,4);
    const moving=dimensions()[0];
    near(len(bake().normals[0]),1);
    renderer('set_cameraVelocityScale',0);
    near(dimensions()[0]-moving,.5,.003);
});

test('Linear color conversion in BakeMesh is optional and never affects opacity',()=>{
    const {renderer,emit,bake}=scene({},{linearPasses:true});
    emit();
    let ink=bake().colors[0];
    near(ink.r,55/255);
    near(ink.a,96/255);
    renderer('set_applyActiveColorSpace',false);
    ink=bake().colors[0];
    near(ink.r,128/255);near(ink.g,200/255);near(ink.a,96/255);
});
