import test from 'node:test';
import assert from 'node:assert/strict';
import {play,loadExample,polyMath} from '../tools/runtime.mjs';

const {v2,color}=polyMath();

function land(){
    const build=loadExample('../Validation/Fixtures/highland'),{doc}=build;
    doc.pixels=true;
    doc.targets={formats:{0:[0,8,4],7:[0,8,4],16:[16,5,5],28:[28,21,21]}};
    doc.terrainTargets={heightmapFormat:21,heightmapTextureFormat:9,heightmapRenderTextureFormat:28,
        holesFormat:5,holesRenderTextureFormat:16,compressedHolesFormat:103,compressedHolesTextureFormat:26};
    doc.terrainPaint={limit:32,linear:false,colors:{}};
    const a=play('',new Map(),{},build),s=a.state,p=a.script('HighlandProbe'),t=p.data;
    const call=(name,...args)=>s.call('TerrainData',name,t,args);
    function activate(rt,r,g=0,b=0,a=1){
        s.targets.select(rt);
        s.targets.clear(true,true,color(r,g,b,a));
    }
    const surface=(w,h,kind=0)=>s.targets.make([w,h,0,kind,1]);
    return {s,p,t,call,activate,surface};
}
const rect=(x,y,width,height)=>({x,y,width,height});

test('A render target roundtrip preserves 16-bit height values including a sub-RGBA8 step',()=>{
    const {s,call,activate,surface}=land();
    const image=call('get_heightmapTexture'),source=surface(6,8,28);
    const h=5678;
    activate(source,h/65535);
    assert.equal(source.channel[0],h);
    const old=call('GetHeight',3,6),texel=call('get_heightmapScale').y/32766;
    call('CopyActiveRenderTextureToHeightmap',rect(2,3,4,5),v2(4,6),2);
    assert.equal(call('GetHeight',3,6),old);
    assert(Math.abs(call('GetHeight',4,6)-h*texel)<1e-6);
    assert.equal(image.channel[10*33+7],h);
    assert.equal(s.targets.active,source);
    const next=surface(33,33,28);
    s.targets.blit(image,next);
    assert.equal(next.channel[10*33+7],h);
    assert.notEqual(next.channel,image.channel);
    activate(next,(h+1)/65535);
    call('CopyActiveRenderTextureToHeightmap',rect(1,2,3,4),v2(4,6),0);
    assert(Math.abs(call('GetHeight',4,6)-h*texel)<1e-6);
    call('SyncHeightmap');
    assert(Math.abs(call('GetHeight',4,6)-(h+1)*texel)<1e-6);
    assert.equal(image.channel[10*33+7],h);
    assert.throws(()=>call('CopyActiveRenderTextureToHeightmap',rect(1,1,33,32),v2(),2));
    assert.throws(()=>call('CopyActiveRenderTextureToHeightmap',rect(0,0,3,4),v2(31,30),2));
    s.targets.select(null);
    assert.throws(()=>call('CopyActiveRenderTextureToHeightmap',rect(0,0,1,1),v2(),2));
});
test('Dirty height regions and SetHeights agree in both directions and release owned targets on resize',()=>{
    const {s,call,activate}=land();
    const image=call('get_heightmapTexture');
    const before=call('GetHeight',0,0);
    activate(image,.25);
    call('DirtyHeightmapRegion',rect(3,5,4,2),2);
    assert.equal(call('GetHeight',0,0),before);
    assert.equal(call('GetHeight',3,5),call('get_size').y*16384/32766);
    const b=call('GetHeights',9,2,1,1);b[0]=.5;
    call('SetHeights',9,2,b);
    assert.equal(image.channel[2*33+9],16383);
    call('set_heightmapResolution',65);
    assert.equal(image.$dead,true);
    assert.equal(s.targets.allocated,0);
    assert.equal(call('get_heightmapTexture').width,65);
});
test('Holes use zero as empty and never copy or sync beyond the requested region',()=>{
    const {call,activate,surface}=land();
    call('set_enableHolesTextureCompression',0);
    const image=call('get_holesTexture');
    assert.equal(image.width,32);
    const src=surface(8,8,16);
    activate(src,0);
    call('CopyActiveRenderTextureToTexture','holes',0,rect(1,1,5,3),v2(1,1),1);
    assert.equal(call('IsHole',2,1),0);
    assert.equal(image.channel[34],0);
    call('SyncTexture','holes');
    assert.equal(call('IsHole',2,1),1);
    assert.equal(call('IsHole',2,4),0);
    activate(image,1);
    call('DirtyTextureRegion','holes',rect(1,2,3,2),0);
    assert.equal(call('IsHole',2,1),1);
    assert.equal(call('IsHole',2,2),0);
    assert.throws(()=>call('CopyActiveRenderTextureToTexture','holes',0,rect(1,2,3,2),v2(),1));
    assert.throws(()=>call('DirtyTextureRegion','bad',rect(1,2,3,2),1));
    call('set_enableHolesTextureCompression',1);
    assert(image.$dead);
    assert.equal(call('get_holesTexture').$type,'Texture2D');
});
test('Deferred control copies commit their union, update cached maps and invalidate the lit surface',()=>{
    const {s,t,call,activate,surface}=land();
    const src=surface(8,8),map=call('GetAlphamapTexture',0);
    const before=[...call('GetAlphamaps',2,5,1,1)];
    activate(src,.4,.6);
    for(const p of [v2(2,5),v2(11,13)])call('CopyActiveRenderTextureToTexture','alphamap',0,rect(1,2,3,2),p,1);
    assert.deepEqual([...call('GetAlphamaps',2,5,1,1)],before);
    call('SyncTexture','alphamap');
    for(const [x,y] of [[2,5],[4,6],[13,14]])assert.deepEqual([...call('GetAlphamaps',x,y,1,1)],[.4,.6]);
    assert.equal(call('GetAlphamapTexture',0),map);
    assert.equal(map.data[4*(2+5*16)],102);
    s.terrain.paint.finish();
    assert(t.output);
    assert.throws(()=>call('CopyActiveRenderTextureToTexture','alphamap',1,rect(1,2,3,2),v2(),0));
    assert.throws(()=>call('DirtyTextureRegion','alphamap',rect(1,2,0,3),1));
    s.terrain.dispose(t);
    assert(map.$dead);
});

test('Deferred heights combine shared sample patches, preserve unrelated writes and notify once',()=>{
    const {s,call,t}=land();
    call('set_heightmapResolution',65);
    const callback={},log=[],broadcast=s.broadcast;
    s.broadcast=(fn,args)=>{
        if(fn!==callback)return broadcast(fn,args);
        const [,{x,y,width,height},sync]=args;
        log.push([x,y,width,height,sync]);
    };
    s.call('TerrainCallbacks','add_heightmapChanged',null,[callback]);
    const stroke=(x,y,delay=true)=>call(delay?'SetHeightsDelayLOD':'SetHeights',x,y,call('GetHeights',1,1,1,1));
    const sync=()=>{call('SyncHeightmap');call('SyncHeightmap');return log.splice(0)};
    stroke(15,49);
    assert.deepEqual(sync(),[[15,49,1,1,0],[0,32,33,33,1]]);
    stroke(3,4);stroke(40,36);
    assert.deepEqual(sync(),[[3,4,1,1,0],[40,36,1,1,0],[0,0,49,49,1]]);
    stroke(6,29);stroke(48,40,false);
    assert.deepEqual(sync(),[[6,29,1,1,0],[48,40,1,1,1],[0,16,17,17,1]]);
    stroke(16,32);stroke(16,32,false);
    assert.deepEqual(sync(),[[16,32,1,1,0],[16,32,1,1,1]]);
    stroke(0,64);
    const clone=s.terrain.clone(t);
    s.call('TerrainData','SyncHeightmap',clone,[]);
    assert.deepEqual(sync(),[[0,64,1,1,0],[0,48,17,17,1]]);
    call('DirtyHeightmapRegion',rect(8,35,4,2),0);
    assert.deepEqual(sync(),[[8,35,4,2,0],[0,32,17,17,1]]);
    call('DirtyHeightmapRegion',rect(4,6,3,1),1);
    assert.deepEqual(sync(),[[4,6,3,1,0],[0,0,17,17,1]]);
    call('DirtyHeightmapRegion',rect(50,24,1,1),2);
    assert.deepEqual(sync(),[[50,24,1,1,1]]);
    stroke(64,0);call('set_heightmapResolution',33);
    assert.deepEqual(sync(),[[64,0,1,1,0]]);
});
