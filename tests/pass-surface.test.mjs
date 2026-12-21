import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const R='Rendering.',C=R+'CommandBuffer',T='RenderTexture';
const identity=[1,0,0,0,0,0,1,0,0,0,0,0,1,0,0,0,0,0,1,0];
function offscreen(linear=false){
    const taps=[[1,0,.25],[0,0,.5],[-1,0,.25]];
    const s=polyScene({v:1,nodes:[],scale:100,origin:[0,0,0],rotation:[0,0,0,1],host:{},
        commands:true,materialOps:true,features:true,fullScreenPasses:true,pipelineHooks:true,
        targets:{linear,z:-.5,w:.5,y:1,textureY:-1},blitKernels:{Seam:{passes:[taps],input:'_MainTex'}}},[]);
    const call=(x,n,...args)=>s.call(typeof x==='string'?x:x.$type,n,typeof x==='string'?null:x,args);
    const target=(w,h=1)=>call(T,'.ctor',w,h,0);
    const image=(a,w=a.length)=>{
        const t=target(w,a.length/w);
        s.targets.uploaded(t,Uint8Array.from(a.flatMap(x=>[x,x,x,255])));
        return t;
    };
    const red=t=>Array.from(s.targets.data(t)).filter((_,i)=>i%4===0);
    const mat=(grade=identity)=>({$type:'Material',values:{},shader:{name:'Invert'},$grade:grade});
    const seam={$type:'Material',values:{},shader:{name:'Seam'}};
    const cmd=call(C,'.ctor');
    const id=()=>call('Matrix4x4','get_identity');
    const execute=()=>call('Graphics','ExecuteCommandBuffer',cmd);
    return {s,call,target,image,red,mat,seam,cmd,id,execute};
}

test('independent color surfaces preserve repeated three-tap quantization',()=>{
    const {call,target,image,red,seam}=offscreen();
    const src=image([0,255,255,0,255,255,0,255]),temp=target(8),dst=target(8);
    call('Graphics','Blit',src,temp,seam);
    call('Graphics','Blit',temp,dst,seam,0);
    assert.deepEqual(red(temp),[64,191,191,128,191,191,128,191]);
    assert.deepEqual(red(dst),[96,159,175,159,175,175,159,175]);
    assert.deepEqual(red(src),[0,255,255,0,255,255,0,255]);
    assert.throws(()=>call('Graphics','Blit',src,src,seam));
    assert.throws(()=>call('Graphics','Blit',src,dst,seam,1));
});

test('color transforms distinguish quadratic and neighborhood coefficients',()=>{
    const {call,target,image,red,mat}=offscreen();
    const src=image([0,128,255,255]),dst=target(4);
    const coeff=Array(92).fill(0);
    coeff[20]=1;
    call('Graphics','Blit',src,dst,mat(coeff));
    assert.deepEqual(red(dst),[0,64,255,255]);
    coeff[20]=0;coeff[0]=1;coeff[60+4*4]=1;
    call('Graphics','Blit',src,dst,mat(coeff),0);
    assert.deepEqual(red(dst),[128,255,255,255]);
});

test('partial writes scale the source UV and preserve pixels outside the viewport',()=>{
    const {s,image,red,mat}=offscreen();
    const src=image([2,3,4,5]),dst=image([6,6,6,6,7,7,7,7],4);
    const viewport={x:1,y:1,width:2,height:1};
    const scaleBias={x:-.5,y:1,z:1,w:0};
    s.features.blit(src,dst,mat(),0,false,{viewport,scaleBias});
    assert.deepEqual(red(dst),[6,6,6,6,7,5,4,7]);
    const rev=dst.revision;
    for(const bad of [{...viewport,x:-1},{...viewport,width:5},{...viewport,y:.5}]){
        assert.throws(()=>s.features.blit(src,dst,mat(),0,false,{viewport:bad}));
        assert.equal(dst.revision,rev);
    }
});

test('projection globals are restored even when a draw throws and custom matrices persist',()=>{
    const {call,id,cmd,execute}=offscreen();
    const get=k=>call('Shader','GetGlobalMatrix',k);
    const m=id();m.m00=2;
    call('Shader','SetGlobalMatrix','unity_MatrixV',m);
    m.m00=5;
    call(cmd,'SetGlobalMatrix',call('Shader','PropertyToID','unity_MatrixV'),m);
    call(cmd,'SetGlobalMatrix','_History',m);
    call(cmd,'SetGlobalMatrix','unity_MatrixInvP',m);
    call(cmd,'DrawProcedural',id(),null,0,0,6,1);
    assert.throws(execute);
    assert.equal(get('unity_MatrixV').m00,2);
    assert.equal(get('unity_MatrixInvV').m00,.5);
    assert.equal(get('unity_MatrixVP').m22,-.5);
    assert.equal(get('unity_MatrixVP').m00,2);
    assert.equal(get('unity_MatrixInvP').m00,5);
    assert.equal(get('_History').m00,5);
});
