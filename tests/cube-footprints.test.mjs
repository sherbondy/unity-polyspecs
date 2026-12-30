import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function sky(side,w,h,aniso=0,steps=false,profile=true){
    const fixture={v:1,nodes:[],types:{},pixels:true,cubemaps:true,buffers:true,
        targets:{linear:false,anisotropicFiltering:aniso},transfers:true,readback:true,scheduling:true};
    if(profile)fixture.host={quality:{index:0,levels:[{anisotropicFiltering:aniso},{anisotropicFiltering:0}]}};
    const s=polyScene(fixture,[]);
    const api=type=>(name,obj,...args)=>s.call(type,name,obj,args);
    const rt=api('RenderTexture'),texture=api('Texture'),q=api('QualitySettings');
    const t=rt('.ctor',null,side,side,0,0),view=rt('.ctor',null,w,h,0,0);
    rt('set_dimension',t,4);
    rt('set_useMipMap',t,+steps);
    rt('set_autoGenerateMips',t,0);
    rt('Create',t);rt('Create',view);
    function paint(value){
        for(let f=0;f<6;f++){
            const data=new Uint8Array(4*side*side);
            for(let j=0;j<data.length;j+=4){
                data[j]=value(f,(j/4)%side,Math.floor(j/4/side));data[j+3]=255;
            }
            s.cubes.write(t,f,data);
        }
    }
    function red(filter,level=1,bias=0){
        texture('set_filterMode',t,filter);
        texture('set_mipMapBias',t,bias);
        texture('set_anisoLevel',t,level);
        rt('ConvertToEquirect',t,view,2);
        const r=s.call('Rendering.AsyncGPUReadback','Request',null,[view,0,null],'','',{texture:true});
        const query=(name,...args)=>s.call('Rendering.AsyncGPUReadbackRequest',name,r,args,'','',{layout:'Byte'});
        query('WaitForCompletion');
        assert.equal(query('get_hasError'),0);
        const pixels=Array.from(s.buffers.toArray(query('GetData',0)));
        assert.ok(pixels.every((x,i)=>i%4!==3||x===255));
        assert.equal(pixels.length,w*h*4);
        return pixels.filter((x,i)=>!(i%4));
    }
    function levels(){
        for(let m=0;m<=Math.log2(side);m++){
            const size=side>>m,tex=api('Texture2D'),tile=tex('.ctor',null,size,size,4,false,true);
            tex('SetPixels',tile,Array(size*size).fill({r:60*m/255,g:0,b:0,a:1}));
            tex('Apply',tile,false,false);
            for(let f=0;f<6;f++)s.call('Graphics','CopyTexture',null,[tile,0,0,t,f,m]);
        }
    }
    return {paint,red,levels,q,texture};
}

test('panorama linear filtering interpolates across the correctly oriented equatorial and polar face edges',()=>{
    const paint=f=>[40,20,180,60,200,0][f];
    const row=sky(2,4,1),col=sky(2,1,2);
    row.paint(paint);col.paint(paint);
    assert.deepEqual(row.red(0),[20,20,40,40]);
    assert.deepEqual(row.red(1),[10,110,120,20]);
    assert.deepEqual(col.red(2),[130,190]);
    row.paint((face,x)=>face===4?(x===0?32:254):0);
    assert.deepEqual(row.red(1),[0,16,127,0]);
    col.paint((face,x,y)=>face===4?(y===0?70:18):0);
    assert.deepEqual(col.red(1),[9,35]);
});

test('panorama LOD includes both diagonals across corners and does not apply the 2D texture bias',()=>{
    const t=sky(16,10,10,0,true);
    t.levels();
    // Unity 6.7 desktop, red bytes at mip levels 0 through 4 are 0,60,120,180,240.
    const expected=[60,60,60,60,60, 180,120,120,120,180, 180,180,120,180,180,
        180,180,120,180,180, 60,60,60,60,60];
    for(const bias of [-1,0,1]){
        const pixels=t.red(0,4,bias);
        for(let i=0;i<100;i++)
            assert.equal(pixels[i],expected[5*Math.floor(i/20)+Math.floor(i%10/2)]);
    }
});

test('panorama obeys the active quality level, global override, filter and per-texture opt out',()=>{
    const u=sky(16,8,4,1,true);
    u.levels();
    const images=(data,lo,hi)=>data.forEach((v,i)=>assert.ok(Math.abs(v-(i<16?lo:hi))<=1));
    images(u.red(2,1),197,197);
    images(u.red(2,4),161,77);
    u.texture('set_anisotropicFiltering',null,2);
    images(u.red(2,1),161,0);
    images(u.red(2,0),197,197);
    images(u.red(0,4),180,180);
    images(u.red(1,1),180,0);
    u.q('SetQualityLevel',null,1,false);
    images(u.red(2,4),197,197);
    const v=sky(16,8,4,2,true,false);
    v.levels();
    images(v.red(2,1),161,0);
});

test('odd helper lanes read a complete footprint and constant color survives multiple anisotropic taps',()=>{
    for(const [w,h] of [[1,1],[9,9],[15,11],[2,11],[19,1],[16,5]]){
        const u=sky(4,w,h,2);
        u.paint(()=>109);
        for(const filter of [0,1,2])assert.ok(u.red(filter,16).every(c=>c===109));
    }
});
