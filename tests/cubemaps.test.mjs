import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const {color}=polyMath();
const red=color(1,0,0,1),green=color(0,1,0,1),blue=color(0,0,1,1);
function fixture(){
    const s=polyScene({v:1,nodes:[],types:{},buffers:true,pixels:true,cubemaps:true,targets:{}},[]);
    const cube=(method,t,...args)=>s.call('Cubemap',method,t,args);
    const tex=(method,t,...args)=>s.call('Texture2D',method,t,args);
    const copy=(...args)=>s.call('Graphics','CopyTexture',null,args);
    return {s,cube,tex,copy};
}
test('Cubemap CPU edits, mips, partial GPU copy and discard stay independent',()=>{
    const {s,cube,copy}=fixture();
    const src=cube('.ctor',null,8,4,true),dst=cube('.ctor',null,8,4,true);
    for(let f=0;f<6;f++){
        cube('SetPixels',src,Array(64).fill(red),f);
        cube('SetPixels',dst,Array(64).fill(blue),f);
    }
    cube('Apply',src);cube('Apply',dst);
    cube('SetPixel',src,2,2,1,green,1);
    cube('SetPixel',dst,1,0,0,red,2);
    copy(src,2,1,2,1,1,1,dst,4,2,1,1);
    assert.equal(cube('GetPixel',dst,4,1,1,2).g,1);
    assert.equal(cube('GetPixel',dst,1,0,0,2).r,1);
    const rgb=(t,f,m,n=0)=>Array.from(s.cubes.read(t,f,m).slice(n*4,n*4+3));
    assert.deepEqual(rgb(dst,4,2,3),[255,0,0]);
    assert.deepEqual(rgb(dst,1,2),[0,0,255]);
    cube('Apply',dst,false,true);
    assert.equal(cube('get_isReadable',dst),0);
    assert.throws(()=>cube('GetPixel',dst,4,0,0,0),/readable/);
    assert.deepEqual(rgb(dst,4,2,3),[0,255,0]);
    copy(src,2,dst,5);
    assert.deepEqual(rgb(dst,5,1,6),[255,0,0]);
    assert.deepEqual(rgb(dst,5,3),[255,0,0]);
    assert.deepEqual(rgb(dst,3,1),[0,0,255]);
    assert.throws(()=>copy(src,6,dst,0),/element|range/);
    assert.throws(()=>copy(src,2,0,dst,2,1),/sizes/);
    assert.throws(()=>cube('SetPixel',src,-1,0,0,green),/element|range/);
});
test('A full Texture2D copy preserves the last upload and unapplied typed edits separately',()=>{
    const {s,tex,copy}=fixture();
    const a=tex('.ctor',null,4,4,4,true),b=tex('.ctor',null,4,4,4,true);
    tex('SetPixels',a,Array(16).fill(red));
    tex('SetPixels',b,Array(16).fill(blue));
    tex('Apply',a);tex('Apply',b);
    const bytes=s.call('Texture2D','GetPixelData',a,[0],'System.Byte','','Byte');
    s.buffers.put(bytes,1,123);
    tex('SetPixel',a,0,0,green,1);
    copy(a,b);
    assert.equal(s.targets.data(b)[1],0);
    assert.equal(Math.round(tex('GetPixel',b,0,0).g*255),123);
    assert.equal(tex('GetPixel',b,0,0,1).g,1);
    assert.equal(b.uploaded[b.uploadLevels[1].offset+1],0);
    tex('Apply',b,false);
    assert.equal(s.targets.data(b)[1],123);
    assert.equal(b.uploaded[b.uploadLevels[1].offset+1],255);
    assert.equal(s.targets.data(a)[1],0);
});
test('A pending capture is split across passes and a released target cannot consume a slot',()=>{
    const {s,cube}=fixture();
    const a=cube('.ctor',null,16,4,false);
    const eye=s.makeNode({camera:true,projection:{fov:40,aspect:1}});
    const launch=mask=>s.call('Camera','RenderToCubemap',eye.components.Camera,[a,mask]);
    assert.equal(launch(63),1);
    const poses=[];
    s.cubes.append(poses,2);
    assert.deepEqual(poses.map(p=>p.face.face),[0,1]);
    assert(s.cubes.pending(a));
    const more=[];
    s.cubes.append(more,8);
    assert.deepEqual(more.map(p=>p.face.face),[2,3,4]);
    const last=[];
    s.cubes.append(last,1);
    assert.deepEqual(last.map(p=>p.face.face),[5]);
    assert(!s.cubes.pending(a));
    assert.equal(launch(2),1);
    assert.equal(launch(2),1);
    const remaining=[];
    s.cubes.append(remaining,8);
    assert.equal(remaining.length,1);
    assert.equal(remaining[0].face.face,1);
    launch(63);
    s.cubes.release(a);
    const empty=[];
    s.cubes.append(empty,8);
    assert.deepEqual(empty,[]);
});

test('Point light cookie coverage is independent of RGBM probe intensity and face order',()=>{
    const {s,cube}=fixture();
    const src=cube('.ctor',null,4,4,false);
    for(let i=0;i<6;i++)cube('SetPixels',src,Array(16).fill(color(.2,.3,.7,i/5)),i);
    cube('Apply',src,false,true);
    const alpha=s.cubes.atlas(src,true),probe=s.cubes.atlas(src);
    const offset=i=>4*((i%3)*4+Math.floor(i/3)*4*16);
    for(let i=0;i<6;i++){
        assert.equal(alpha[offset(i)+3],i*51);
        assert.equal(probe[offset(i)+3],probe[3]);
        assert.ok(probe[offset(i)+2]>0);
    }
});
