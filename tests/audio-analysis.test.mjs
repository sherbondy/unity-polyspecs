import assert from 'node:assert/strict';
import test from 'node:test';
import {polyScene} from '../tools/runtime.mjs';

function fixture(){
    const state=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],mixers:[],
        voices:{sampleRate:48000,clips:[],groups:[],sampleData:true,output:true,analysis:true},
        nodes:[{id:1,name:'Band',speakers:[{playOnAwake:false},{playOnAwake:false}]}]},[]);
    const [a,b]=state.map[1].speakers;
    const analysis=state.sounds.analysis;
    const read=(source,spectrum,...args)=>state.call(source?'AudioSource':'AudioListener',
        spectrum?'GetSpectrumData':'GetOutputData',source,args);
    const feed=(src,pcm,gain=1)=>analysis.add(src,{samples:pcm},pcm.length/2,gain);
    const flush=()=>{analysis.flush();state.time.frameCount++};
    return {state,a,b,read,feed,flush};
}
function tone(size,signal){
    const values=new Float32Array(size*2);
    for(let i=0;i<size;i++)values.set(signal(i),i*2);
    return values;
}
test('source, one-shot and listener meters follow the actual stereo blocks and handle partial queue fills',()=>{
    const {a,b,read,feed,flush}=fixture();
    const v=new Array(4).fill(12);
    assert.equal(read(a,false,v,0),undefined);
    assert.deepEqual(v,[0,0,0,0]);
    read(null,false,v,1);
    feed(a,new Float32Array([1,0,2,1,3,2,4,3]),.125);
    feed(a,new Float32Array([1,1,-1,-1]),.25);
    feed(b,new Float32Array([0,1,0,1,0,1,0,1]),.5);
    flush();
    read(a,false,v,0);assert.deepEqual(v,[.375,0,.375,.5]);
    assert.deepEqual([...read(null,false,4,1)],[.75,.375,.75,.875]);
    assert.deepEqual([...read(b,false,4,1)],[0,0,0,0]);
    feed(b,new Float32Array([.5,-.25]));flush();
    read(null,false,v,1);assert.deepEqual(v,[.375,.75,.875,-.25]);
    read(b,false,v,0);assert.deepEqual(v,[0,0,0,.5]);
    flush();
    read(null,false,v,1);assert.deepEqual(v,[0,0,0,0]);
});

test('windowed source and listener spectra match a direct DFT across block boundaries',()=>{
    const {a,read,feed,flush}=fixture();
    const v=Array(64),y=Array(64);
    read(a,true,v,0,0);read(null,true,y,1,0);
    const pcm=tone(179,i=>[.7*Math.sin(.41*i)+.07*Math.cos(1.7*i),Math.cos(.19*i)]);
    feed(a,pcm.subarray(0,96));flush();
    feed(a,pcm.subarray(96,350));flush();
    feed(a,pcm.subarray(350));flush();
    const windows=[
        ()=>1,t=>1-Math.abs(2*t-1),t=>.54-.46*Math.cos(t*2*Math.PI),t=>.5*(1-Math.cos(t*2*Math.PI)),
        t=>.42-.5*Math.cos(2*Math.PI*t)+.08*Math.cos(4*Math.PI*t),
        t=>.35875-.48829*Math.cos(2*Math.PI*t)+.14128*Math.cos(4*Math.PI*t)-.01168*Math.cos(6*Math.PI*t)
    ];
    for(const [mode,w] of windows.entries()){
        read(a,true,v,0,mode);read(null,true,y,1,mode);
        for(let bin=0;bin<64;bin++)for(let channel=0;channel<2;channel++){
            let x=0,z=0;
            for(let j=0;j<128;j++){
                const f=pcm[2*(51+j)+channel]*w(j/128),angle=j/128*bin*2*Math.PI;
                x+=f*Math.cos(angle);z-=f*Math.sin(angle);
            }
            const expected=Math.hypot(x,z)/128;
            assert(Math.abs(expected-(channel?y:v)[bin])<4e-8);
        }
    }
});

test('maximum FFT and output size cross a complete ring wrap without channel leakage',()=>{
    const {a,read,feed,flush}=fixture();
    read(a,false,4,1);
    feed(a,tone(43,()=>[1,.75]));flush();
    feed(a,tone(16384,i=>[0,Math.sin(i*2*Math.PI*125/16384)]));flush();
    const bins=read(a,true,8192,1,0);
    assert.equal(bins.length,8192);
    assert(Math.abs(bins[125]-.5)<1e-7);
    assert(bins.every((v,i)=>i===125||v<1e-7));
    assert(read(a,false,16384,0).every(x=>x===0));
    for(const args of [[true,63,1,0],[true,16384,1,0],[true,128,1,6],[true,64,2,0],[false,0,1],[false,129,0]]){
        assert.throws(()=>read(a,...args),e=>e.$type.includes('Argument'));
    }
});
