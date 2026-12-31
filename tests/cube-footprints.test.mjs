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

// Captured on Metal with Unity 6000.7.1f1. RGBA32 inputs are linear.
// Use distinct, non-monotone colors so each mip can be identified in both
// float (before attachment conversion) and UNorm (after conversion) results.
function projectedMips(side,width,height,aniso=0){
    const fixture={v:1,nodes:[],types:{},pixels:true,cubemaps:true,buffers:true,
        targets:{linear:false,anisotropicFiltering:+!!aniso,formats:{0:[0,8,8],11:[11,52,52]}},
        transfers:true,readback:true,scheduling:true};
    const s=polyScene(fixture,[]);
    const api=type=>(name,obj,...args)=>s.call(type,name,obj,args);
    const rt=api('RenderTexture'),texture=api('Texture'),tex=api('Texture2D');
    const t=rt('.ctor',null,side,side,0,aniso?11:0);
    rt('set_dimension',t,4);
    rt('set_useMipMap',t,1);
    rt('set_autoGenerateMips',t,0);
    rt('Create',t);
    texture('set_filterMode',t,2);
    texture('set_anisoLevel',t,aniso);
    for(let i=0;i<=Math.log2(side);i++){
        const edge=side>>i,tile=tex('.ctor',null,edge,edge,aniso?20:4,false,true);
        const color=aniso?{r:i,g:1-i/8,b:2**-i,a:1}:
            {r:((60*i)&255)/255,g:((255-60*i)&255)/255,b:((37*i+21)&255)/255,a:((73*i+17)&255)/255};
        tex('SetPixels',tile,Array(edge*edge).fill(color));
        tex('Apply',tile,false,false);
        for(let face=0;face<6;face++)s.call('Graphics','CopyTexture',null,[tile,0,0,t,face,i]);
    }
    return wide=>{
        const target=rt('.ctor',null,width,height,0,wide?11:0);
        rt('Create',target);
        rt('ConvertToEquirect',t,target,2);
        const handle=s.call('Rendering.AsyncGPUReadback','Request',null,[target,0,null],'','',{texture:true});
        const query=(name,...args)=>s.call('Rendering.AsyncGPUReadbackRequest',name,handle,args,'','',{layout:'Byte'});
        query('WaitForCompletion');
        assert.equal(query('get_hasError'),0);
        const bytes=Uint8Array.from(s.buffers.toArray(query('GetData',0)));
        assert.equal(bytes.length,width*height*(wide?16:4));
        return wide?new Float32Array(bytes.buffer):bytes;
    };
}

test('Unity 6.7 Metal trilinear cube samples retain separate sampler and destination precision',()=>{
    // [row-major pixel index, four sampler numerators over 4080, four output bytes].
    for(const [side,w,h,rows] of [
        [16,17,9,[
            [0,1635,2445,1344,2261,102,153,84,141],
            [2,1620,2460,1335,2243,101,154,83,140],
            [4,1628,2453,1340,2252,102,153,84,141],
            [8,1609,2471,1328,2229,101,154,83,139],
            [34,1969,2111,1550,2667,123,132,97,167]
        ]],
        [64,25,24,[
            [0,2025,2055,1585,2736,127,128,99,171],
            [2,2010,2070,1576,2718,126,129,99,170],
            [4,1984,2096,1559,2686,124,131,97,168],
            [6,2018,2063,1580,2727,126,129,99,170],
            [8,1999,2081,1569,2704,125,130,98,169]
        ]],
        [96,19,9,[
            [0,2934,1147,2875,1186,183,72,180,74],
            [2,2983,1098,2866,1167,186,69,179,73],
            [4,2958,1122,2871,1177,185,70,179,74],
            [6,3019,1061,2859,1154,189,66,179,72],
            [38,2186,1894,3016,1464,137,118,188,92]
        ]]
    ]){
        const project=projectedMips(side,w,h),wide=project(true),narrow=project(false);
        for(const [index,...expected] of rows){
            const pos=index*4;
            assert.deepEqual([...wide.slice(pos,pos+4)],expected.slice(0,4).map(n=>Math.fround(n/4080)));
            assert.deepEqual([...narrow.slice(pos,pos+4)],expected.slice(4));
        }
    }
});

test('anisotropic footprints select fractional LOD without clipping floating point cubemap values',()=>{
    // Red stores the level, green its complement, alpha is constant.
    for(const [w,h,aniso,expected] of [
        [8,4,2,[685,685,685,685,685,685]],
        [20,10,2,[131,126,131,117,117,131]],
        [16,8,8,[99,105,99,105,99,105]]
    ]){
        const wide=projectedMips(16,w,h,aniso)(true);
        for(let i=0;i<expected.length;i++){
            const start=8*i,t=expected[i]/256;
            assert.deepEqual([wide[start],wide[start+1],wide[start+3]],[t,1-t/8,1]);
            assert.deepEqual(wide.slice(start,start+4),wide.slice(start+4,start+8));
        }
    }
});
