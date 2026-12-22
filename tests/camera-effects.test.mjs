import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const M=polyMath(),eq=(x,y)=>assert.ok(Math.abs(x-y)<1e-5,x+' vs '+y);
const bloom={enabled:false,intensity:0,threshold:1,softKnee:.5,clamp:65472,diffusion:7,color:[1,1,1,1]};
const adjust={enabled:false,postExposure:0,tint:0,temperature:0,saturation:0,contrast:0,gradingMode:1,tonemapper:0};
const volume=(id,effects,layer=3,props={})=>({id,layer,postVolumes:[{effects,weight:1,isGlobal:true,enabled:true,...props}]});
const camera=(id,mask,trigger=0)=>({id,camera:true,p:[0,0,-4],imageLayer:{mask,trigger,enabled:true}});
function setup(profiles,nodes){
    const classic={profiles,defaults:{Bloom:bloom,ColorGrading:adjust}};
    const s=polyScene({v:1,camera:1,types:{},targets:{linear:true},hasDisplay:true,aspect:1.6,
        post:{classic,components:{},color:true,lutSize:32},nodes:[camera(1,8),...nodes]},[]);
    s.tick(1/60);
    const draw=(id=1)=>{const n=s.map[id];s.post.camera(n);return n.projection.post};
    return {s,draw};
}

test('built-in camera layers blend the original parameters by priority and keep histories separate',()=>{
    const {s,draw}=setup([
        {Bloom:{enabled:true,intensity:10,softKnee:.125},ColorGrading:{enabled:true,saturation:30,tonemapper:2}},
        {Bloom:{intensity:20,threshold:2,color:[1,0,0,1]},ColorGrading:{saturation:-10}},
        {Vignette:{enabled:true,center:[.4,.7],intensity:.4,rounded:true,roundness:.2}}
    ],[volume(2,1,3,{priority:2,weight:.5}),volume(3,0,3,{priority:-3}),camera(4,16),volume(5,2,4)]);
    const a=draw();
    assert.equal(a.length,92);assert.ok(a.every(Number.isFinite));assert.equal(a.curves.data.length,2048);
    eq(a[2],1.1);eq(a[11],2);eq(a[80],Math.pow(1.5,2.2));eq(a[81],Math.pow(2,1.5)-1);
    eq(a[87],-.75);assert.ok(a[84]>a[85]);
    assert.equal(a,draw());
    const b=draw(4);
    assert.equal(a[3],1);assert.equal(b[3],2);assert.equal(b.curves,null);
    eq(b[81],0);eq(b[12],.4);eq(b[13],.7);eq(b[14],1.2);eq(b[19],1);eq(b[91],5);eq(a[91],1);
    assert.equal(draw(),a);
    s.map[2].volumes[0].priority=-8;s.post.tick();
    eq(draw()[81],1);eq(draw()[2],1.3);
    s.map[1].imageLayer.$enabled=false;assert.equal(draw(),null);
    s.map[1].imageLayer.$enabled=true;
    s.post.activate(s.map[3].volumes[0],false);
    assert.equal(draw(),null);
    s.post.activate(s.map[3].volumes[0],true);
    eq(draw()[81],1);
    s.map[1].imageLayer.mask=0;assert.equal(draw(),null);
});
test('a moving camera trigger fades a local built-in volume across the correct falloff without leaking into global cameras',()=>{
    const local=volume(2,0,3,{isGlobal:false,blendDistance:1});
    const {s,draw}=setup([{ColorGrading:{enabled:true,postExposure:2}}],[local,camera(3,8,4),{id:4}]);
    const v=s.map[2].volumes[0];
    assert.equal(draw(),null);assert.equal(draw(3),null);
    const before=s.call;
    v.colliders=[{$node:s.map[2],shape:{enabled:true}}];
    let calls=0;
    s.call=(type,k,t,args,...rest)=>{
        if(type==='Collider'&&k==='ClosestPoint'){calls++;return M.v()}
        return before(type,k,t,args,...rest);
    };
    const go=x=>{before('Transform','set_position',s.map[4].components.Transform,[M.v(x,0,0)]);return draw(3)};
    eq(go(0)[0],4);eq(go(1)[0],Math.pow(2,1.5));assert.equal(go(2),null);
    assert.equal(go(2.01),null);assert.equal(draw(),null);assert.equal(calls,4);
    v.blendDistance=0;eq(go(0)[0],4);assert.equal(go(.01),null);
});
test('animated noise, color curves and lookup textures update independently of the source profile',()=>{
    const ramp=Array.from({length:128},(_,i)=>1-i/128);
    const profile={Grain:{enabled:true,intensity:.25,lumContrib:.6},
        ColorGrading:{enabled:true,gradingMode:0,ldrLut:'grade',ldrLutContribution:.65,redCurve:ramp,brightness:-20},
        LensDistortion:{enabled:true,intensity:-50,scale:1.5},ChromaticAberration:{enabled:true,intensity:.1}};
    const before=JSON.stringify(profile);
    const {s,draw}=setup([profile],[volume(2,0)]);
    const first=draw(),frame=first[79];
    eq(first[0],.8);eq(first[76],.005);eq(first[74],1/1.5);eq(first[75],-.5);
    assert.equal(first[77],.25);assert.equal(first.lookup,'grade');eq(first.amount,.65);
    assert.ok(first.curves.data[1]>first.curves.data[4*120+1]);
    s.tick(.04);
    const second=draw();
    assert.equal(first[79],frame);assert.notEqual(second[79],frame);
    assert.equal(first.curves,second.curves);assert.equal(second.lookup,'grade');
    assert.equal(JSON.stringify(profile),before);
});
