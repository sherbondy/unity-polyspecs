import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const game=(params={})=>polyScene({v:1,dt:.02,types:{},spriteAPI:true,pixels:true,nodes:[{id:1,active:true,
    name:'screen',kind:'SpriteRenderer',parts:[{color:[1,1,1,1]}],sprite:-1,p:[0,0,0],s:[1,1,1],q:[0,0,0,1]}],...params},[]);
function setup(){
    const s=game(),n=s.map[1],image=s.component(n,'SpriteRenderer');
    const call=(x,name,...args)=>s.call('Sprite',name,x,args);
    const tex=(w=16,h=16)=>s.call('Texture2D','.ctor',null,[w,h,4,false]);
    const set=x=>s.call('SpriteRenderer','set_sprite',image,[x]);
    return {s,n,image,call,tex,set};
}
const center={x:.5,y:.5},area={x:2,y:4,width:8,height:8};

const xy=items=>Array.from(items,p=>[p.x,p.y]);

test('Sprite.Create retains its texture, normalizes UVs, and keeps geometry reads independent',()=>{
    const {call,tex,s,n,set}=setup(),texture=tex();
    const sp=call(null,'Create',texture,area,{x:.25,y:.75},8,0,0,{x:1,y:2,z:3,w:4},false);
    assert.equal(call(sp,'get_texture'),texture);
    assert.deepEqual({...call(sp,'get_textureRect')},area);
    assert.deepEqual({...call(sp,'get_pivot')},{x:2,y:6});
    assert.deepEqual({...call(sp,'get_border')},{x:1,y:2,z:3,w:4});
    assert.equal(call(sp,'get_pixelsPerUnit'),8);
    assert.deepEqual(xy(call(sp,'get_vertices')),[[-.25,.25],[.75,.25],[-.25,-.75],[.75,-.75]]);
    assert.deepEqual(xy(call(sp,'get_uv')),[[.125,.75],[.625,.75],[.125,.25],[.625,.25]]);
    const tris=call(sp,'get_triangles'),vs=call(sp,'get_vertices');
    tris[0]=3;vs[1].x=8;
    assert.equal(call(sp,'get_triangles')[0],0);
    assert.equal(call(sp,'get_vertices')[1].x,.75);
    set(sp);
    assert.equal(n.parts[0].texture,texture.id);
    assert.equal(n.parts[0].mesh,sp.mesh);
    const panel=s.doc.meshes[sp.quad].runtime;
    assert.equal(panel.vertices[0],-.5);
    assert.equal(panel.vertices[1],.5);
    assert.equal(s.doc.meshes[sp.mesh].runtime.vertices[0],-.25);
    assert.equal(call(sp,'GetPhysicsShapeCount'),0);
});

test('a failed Sprite.Create or geometry override does not publish a partial object',()=>{
    const {call,tex,s}=setup(),texture=tex();
    assert.equal(call(null,'Create',null,area,center),null);
    assert.throws(()=>call(null,'Create',texture,area,center,0),/positive/);
    assert.throws(()=>call(null,'Create',texture,{...area,x:12},center),/rectangle/);
    assert.throws(()=>call(null,'Create',texture,area,center,8,0,0,null,true,[{texture}]),/secondary/i);
    assert.equal(s.visual.sprites.length,0);
    const sp=call(null,'Create',texture,area,center);
    const before=sp.mesh;
    assert.throws(()=>call(sp,'OverrideGeometry',[center,center,center],[1,2,3]),/geometry/);
    assert.throws(()=>call(sp,'OverrideGeometry',null,[]));
    assert.throws(()=>call(sp,'OverrideGeometry',[center,{x:0,y:Infinity},center],[0,1,2]),/Non-finite/);
    assert.equal(before,sp.mesh);
    assert.equal(Object.keys(s.doc.meshes).length,2);
});

test('runtime and cloned sprites release mesh and registry entries without aliasing held references',()=>{
    const {s,tex,call,n,set}=setup(),t=tex();
    const held=call(null,'Create',t,area,center,8);
    for(let i=0;i<1024;i++){
        const image=call(null,'Create',t,area,center,8);
        const copy=s.call('Object','Instantiate',null,[image]);
        set(copy);
        s.call('Object','Destroy',null,[image]);
        assert.equal(n.sprite,copy);
        s.call('Object','DestroyImmediate',null,[copy]);
        assert.equal(n.sprite,null);
    }
    assert.deepEqual(Object.keys(s.visual.sprites),[String(held.index)]);
    assert.equal(s.visual.sprites.length,0);
    assert.equal(Object.keys(s.doc.meshes).length,2);
    s.call('Object','Destroy',null,[held]);
    const next=call(null,'Create',t,area,center,8);
    s.visual.sprite(n,held.index);
    assert.equal(n.sprite,null);
    set(next);
    assert.equal(n.sprite,next);
});

test('geometry changes invalidate assigned renderers and preserve copy-on-write clones',()=>{
    const {call,tex,s,n,set}=setup(),sp=call(null,'Create',tex(),area,center,4);
    set(sp);
    const clone=s.call('Object','Instantiate',null,[sp]);
    assert.notEqual(clone.index,sp.index);
    const old=sp.mesh,points=[{x:0,y:0},{x:4,y:8},{x:8,y:0}],tri=[0,1,2];
    call(sp,'OverrideGeometry',points,tri);
    tri[0]=2;points[0].x=8;
    assert.equal(s.doc.meshes[old],undefined);
    assert.equal(n.parts[0].mesh,sp.mesh);
    assert.deepEqual(xy(call(sp,'get_vertices')),[[-1,-1],[0,1],[1,-1]]);
    assert.deepEqual(xy(call(sp,'get_uv')),[[.125,.25],[.375,.75],[.625,.25]]);
    assert.equal(call(clone,'get_vertices').length,4);
    assert.deepEqual(Array.from(call(sp,'get_triangles')),[0,1,2]);
    s.call('Object','Destroy',null,[clone]);
    assert(!Object.hasOwn(s.visual.sprites,clone.index));
    assert.equal(n.sprite,sp);
    s.call('Object','DestroyImmediate',null,[sp]);
    assert.equal(n.sprite,null);
    assert.equal(Object.keys(s.doc.meshes).length,0);
});

test('a sprite change listener can remove itself during dispatch',()=>{
    const {s,call,tex,image,set}=setup();
    const texture=tex(),left=call(null,'Create',texture,area,center),right=call(null,'Create',texture,area,center);
    const seen=[];
    const on=fn=>s.call('SpriteRenderer','RegisterSpriteChangeCallback',image,[fn]);
    const off=fn=>s.call('SpriteRenderer','UnregisterSpriteChangeCallback',image,[fn]);
    const a={id:11,$nativeDelegate:x=>{assert.equal(x,image);seen.push(1);off(a)}};
    const b={id:12,$nativeDelegate:x=>{assert.equal(x,image);seen.push(2)}};
    on(a);on(b);set(left);set(left);set(right);set(null);off(b);set(left);
    assert.deepEqual(seen,[1,2,2,2]);
});

test('sprite physics shape replacement is atomic and clears the supplied output list',()=>{
    const {call,tex}=setup(),sp=call(null,'Create',tex(),area,center,8);
    const p=[{x:0,y:0},{x:1,y:1},{x:2,y:0}];
    call(sp,'OverridePhysicsShape',[p,p.slice().reverse()]);
    p[0].x=66;
    const list=[center,center,center,center];
    assert.equal(call(sp,'GetPhysicsShapeCount'),2);
    assert.equal(call(sp,'GetPhysicsShapePointCount',1),3);
    assert.equal(call(sp,'GetPhysicsShape',0,list),3);
    assert.deepEqual(xy(list),[[-.5,-.5],[-.375,-.375],[-.25,-.5]]);
    list[0].x=7;
    assert.throws(()=>call(sp,'OverridePhysicsShape',[p,[center,center]]),/three/);
    assert.equal(call(sp,'GetPhysicsShape',0,list),3);
    assert.equal(list[0].x,-.5);
    assert.throws(()=>call(sp,'GetPhysicsShape',2,list),/index/);
    call(sp,'OverridePhysicsShape',[]);
    assert.equal(call(sp,'GetPhysicsShapeCount'),0);
});

test('secondary textures and ScriptableObject references are independent of mutable return arrays',()=>{
    const {call,tex}=setup(),a=tex(),b=tex(),c=tex();
    const sp=call(null,'Create',a,area,center,8,0,0,null,false,[
        {name:'_MaskTex',texture:b},{name:'Detail',texture:c}]);
    assert.equal(call(sp,'GetSecondaryTextureCount'),2);
    const out=Array(1);
    assert.equal(call(sp,'GetSecondaryTextures',out),1);
    assert.equal(out[0].name,'_MaskTex');assert.equal(out[0].texture,b);
    out[0].name='other';out.length=3;
    assert.equal(call(sp,'GetSecondaryTextures',out),2);
    assert.equal(out[0].name,'_MaskTex');assert.equal(out[1].texture,c);
    const first={$asset:true},second={$asset:true};
    assert(call(sp,'AddScriptableObject',first));
    assert.equal(call(sp,'GetScriptableObjectsCount'),1);
    assert(call(sp,'SetScriptableObjectAt',second,0));
    assert.equal(call(sp,'GetScriptableObjects',out),1);
    assert.equal(out[0],second);
    assert(call(sp,'RemoveScriptableObjectAt',0));
    assert.equal(call(sp,'GetScriptableObjectsCount'),0);
});

test('generated contours keep disjoint islands, diagonal corners and holes separate',()=>{
    const {call,tex}=setup(),texture=tex(64,64);
    for(let y=0;y<64;y++)for(let x=0;x<64;x++){
        const frame=x>=20&&x<44&&y>=20&&y<44&&!(x>=24&&x<40&&y>=24&&y<40);
        const diag=x===y&&(y===6||y===11);
        texture.data[(y*64+x)*4+3]=frame||diag?255:0;
    }
    const sp=call(null,'Create',texture,{x:0,y:0,width:64,height:64},center,1,0,1,null,true);
    assert.equal(call(sp,'GetPhysicsShapeCount'),4);
    let sum=0;
    for(let i=0;i<4;i++){
        const line=[];
        const k=call(sp,'GetPhysicsShape',i,line);
        assert(k>=4);
        for(let j=0;j<k;j++){
            const a=line[j],b=line[(j+1)%k];
            sum+=(a.x*b.y-a.y*b.x)*.5;
        }
    }
    assert.equal(sum,28*28-12*12+2*25);
    assert(call(sp,'get_triangles').length>6);
});

test('tight sprites retain their pivot, bounds and UVs as the visible area shrinks',()=>{
    const {call,tex}=setup(),t=tex(128,128);
    for(let y=0;y<128;y++)for(let x=0;x<128;x++)
        t.data[(128*y+x)*4+3]=x>=8&&x<27&&y>=6&&y<21?255:0;
    const create=(mode,e=0)=>call(null,'Create',t,{x:0,y:0,width:64,height:64},
        {x:.25,y:.75},1,e,mode,null,true);
    const sp=create(1),wide=create(1,2),full=create(0);
    const bounds=p=>{const a=xy(p).flat(),x=a.filter((_,i)=>!(i%2)),y=a.filter((_,i)=>i%2);
        return [Math.min(...x),Math.min(...y),Math.max(...x),Math.max(...y)]};
    for(const s of [sp,wide,full]){
        const b=call(s,'get_bounds');
        assert.deepEqual([b.center.x,b.center.y,b.size.x,b.size.y],[16,-16,64,64]);
        assert(Math.abs(b.size.z-.2)<1e-5);
        const line=[];
        assert.equal(call(s,'GetPhysicsShapeCount'),1);
        call(s,'GetPhysicsShape',0,line);
        assert.deepEqual(bounds(line),[-10,-44,13,-25]);
    }
    assert.deepEqual(bounds(call(sp,'get_vertices')),[-10,-44,13,-25]);
    assert.deepEqual(bounds(call(wide,'get_vertices')),[-11,-45,14,-24]);
    assert.deepEqual(bounds(call(sp,'get_uv')),[6/128,4/128,29/128,23/128]);
    assert.deepEqual(bounds(call(full,'get_vertices')),[-16,-48,48,16]);
    for(let i=3;i<t.data.length;i+=4)if(t.data[i])t.data[i]=1;
    const faint=create(1);
    assert.deepEqual(bounds(call(faint,'get_vertices')),[-10,-44,13,-25]);
    assert.equal(call(faint,'GetPhysicsShapeCount'),0);
    for(const a of [200,201]){
        for(let i=3;i<t.data.length;i+=4)if(t.data[i])t.data[i]=a;
        assert.equal(call(create(0),'GetPhysicsShapeCount'),a===201?1:0);
    }
    t.data.fill(0);
    assert.equal(call(create(1),'GetPhysicsShapeCount'),0);
});

test('empty, fractional and negative-origin rectangles retain finite mesh data',()=>{
    const {call,s,tex}=setup(),t=tex(64,64);
    for(const rect of [{x:0,y:0,width:0,height:0},{x:0,y:0,width:-3,height:2},{x:0,y:0,width:16.5,height:12},{x:-2,y:-1,width:32,height:32}]){
        const sp=call(null,'Create',t,rect,center,100);
        assert.deepEqual({...call(sp,'get_rect')},rect);
        assert.equal(call(sp,'get_uv')[0].x,rect.x/64);
        for(const mesh of [sp.mesh,sp.quad])assert(s.doc.meshes[mesh].runtime.vertices.every(Number.isFinite));
    }
});

test('Unity 6.7 outlines share paths with physics shapes and support read-only views',()=>{
    const s=game({spans:true}),t=s.call('Texture2D','.ctor',null,[16,16,4,false]);
    const sp=s.call('Sprite','Create',null,[t,area,center,8]);
    const call=(name,...args)=>s.call('Sprite',name,sp,args);
    const shape=[{x:0,y:0},{x:8,y:0},{x:4,y:6}];
    call('OverridePhysicsOutline',[shape]);
    shape[0].x=2;
    assert.equal(call('GetPhysicsShapeCount'),1);
    assert.equal(call('GetPhysicsOutlineCount'),1);
    assert.equal(call('GetPhysicsOutlinePointCount',0),3);
    const row=[null];
    assert.equal(call('GetPhysicsOutline',0,row),3);
    const span=call('GetPhysicsOutline',0);
    assert.equal(span.$type,'System.ReadOnlySpan`1');
    assert.equal(s.spans(span.$type,'get_Length',span,[],'Vector2'),3);
    assert.deepEqual(xy(row),xy(span.values));
    row[0].x=8;
    assert.equal(call('GetPhysicsOutline',0).values[0].x,-.5);
    call('OverridePhysicsShape',[]);
    assert.throws(()=>call('GetPhysicsOutline',0),/index/);
});

function animation(){
    const s=game({spriteBlend:true,morphs:true,buffers:true,compute:{},values:true}),n=s.map[1],r=s.component(n,'SpriteRenderer');
    const image=s.call('Texture2D','.ctor',null,[16,16,4,false]);
    const sp=s.call('Sprite','Create',null,[image,area,center,8,0,0]);
    const call=(name,...args)=>s.call('Sprite',name,sp,args);
    const show=(name,...args)=>s.call('SpriteRenderer',name,r,args);
    const array=(count,index=0,delta=.2)=>{
        const a=s.buffers.make('Unity.Collections.NativeArray`1',count,2,null,40);
        for(let i=0;i<count;i++)s.buffers.put(a,i,{$type:'U2D.SpriteBlendShapeVertex',$struct:true,
            index:index+i,vertex:{x:delta,y:0,z:0},normal:{x:.1,y:.25,z:0},tangent:{x:0,y:.5,z:-.1}});
        return a;
    };
    show('set_sprite',sp);
    return {s,n,sp,show,call,array};
}

test('Sprite blend data round trips and remains independent after cloning and updating a frame',()=>{
    const {s,sp,show,array,call}=animation();
    assert.equal(call('GetBlendShapeIndex','bend'),-1);
    assert.equal(call('AddBlendShape','bend'),0);
    assert.throws(()=>call('AddBlendShape','bend'),/exists/);
    assert.equal(call('get_blendShapeCount'),1);
    assert.equal(call('GetBlendShapeName',0),'bend');
    assert.equal(call('GetBlendShapeIndex','Bend'),-1);
    const rows=array(2);
    assert.equal(call('AddBlendShapeFrame',0,100,rows),0);
    assert.throws(()=>call('AddBlendShapeFrame',0,60,rows),/greater/);
    s.buffers.put(rows,0,null);
    assert.equal(call('GetBlendShapeFrameCount',0),1);
    assert.equal(call('GetBlendShapeFrameWeight',0,0),100);
    assert.equal(call('GetBlendShapeFrameVertexCount',0,0),2);
    call('GetBlendShapeFrame',0,0,rows);
    const value=s.buffers.get(rows,0);
    assert.deepEqual([value.index,value.vertex.x,value.normal.y,value.tangent.z],[0,Math.fround(.2),.25,Math.fround(-.1)]);
    const twin=s.call('Object','Instantiate',null,[sp]);
    call('UpdateBlendShapeFrame',0,0,array(2,2,-.2));
    call('GetBlendShapeFrame',0,0,rows);
    assert.equal(s.buffers.get(rows,0).index,2);
    s.call('Sprite','GetBlendShapeFrame',twin,[0,0,rows]);
    assert.equal(s.buffers.get(rows,0).index,0);
    assert.throws(()=>call('GetBlendShapeFrame',0,0,array(1)),/size/);
    assert.throws(()=>call('UpdateBlendShapeFrame',0,0,array(1)),/count/);
    assert.throws(()=>call('AddBlendShapeFrame',0,110,array(1,8)),/index/);
    assert.equal(call('AddBlendShape','wave'),1);
    assert.throws(()=>call('AddBlendShapeFrame',0,120,array(1)),/last channel/);
    assert.equal(call('AddBlendShapeFrame',1,-25,array(1)),0);
    assert.equal(call('AddBlendShapeFrame',1,0,array(1)),1);
    show('SetBlendShapeWeight',0,-25);
    show('set_sprite',null);show('set_sprite',twin);
    assert.equal(show('GetBlendShapeWeight',0),-25);
    call('ClearBlendShapes');
    assert.equal(call('get_blendShapeCount'),0);
    assert.equal(s.call('Sprite','get_blendShapeCount',twin,[]),1);
});

test('Sprite renderer weights deform only the chosen vertices and only on the selected instance',()=>{
    const {s,sp,n,call,show,array}=animation();
    call('AddBlendShape','press');
    call('AddBlendShapeFrame',0,50,array(1,0,-.25));
    call('AddBlendShapeFrame',0,100,array(1,0,-.625));
    const source=s.doc.meshes[sp.mesh].runtime.vertices;
    const copy=s.duplicate(n,[]),image=s.component(copy,'SpriteRenderer');
    show('SetBlendShapeWeight',0,75);
    assert.equal(s.call('SpriteRenderer','GetBlendShapeWeight',image,[0]),0);
    const deform=o=>s.morphs.deform(source.slice(),source,o.morph.spriteFrames,o.morph.weights);
    assert.equal(deform(n)[0],source[0]-.4375);
    const basis=Array.from({length:4},()=>[1,0,0,-1]).flat(),tangent=basis.slice();
    const draw=()=>s.morphs.deform(source.slice(),source,n.morph.spriteFrames,n.morph.weights,tangent,basis);
    const out=draw();
    assert(out[3]>0&&out[4]>0);
    assert(tangent[1]>.4&&tangent[2]<0&&tangent[3]===-1);
    assert.deepEqual(tangent.slice(4),basis.slice(4));
    const once=tangent.slice();
    draw();
    assert.deepEqual(tangent,once);
    assert.equal(deform(copy)[0],source[0]);
    assert.equal(deform(n)[8],source[8]);
    show('SetBlendShapeWeight',0,120);
    assert.equal(show('GetBlendShapeWeight',0),120);
    call('UpdateBlendShapeFrame',0,1,array(1,0,-.75));
    show('SetBlendShapeWeight',0,100);
    assert.equal(deform(n)[0],source[0]-.75);
    assert.equal(deform(copy)[0],source[0]);
    call('ClearBlendShapes');
    assert(!n.morph&&!copy.morph);
});

test('Sprite blend buffers expose Unity frame ordering and per-vertex offsets on shared storage',()=>{
    const {call,array,s}=animation();
    assert.throws(()=>call('GetBlendShapeBuffer'),/empty/);
    call('AddBlendShape','bend');
    const both=array(2);
    const b=s.buffers.get(both,1);
    b.index=3;s.buffers.put(both,1,b);
    call('AddBlendShapeFrame',0,100,both);
    call('AddBlendShapeFrame',0,120,array(1,3,1.25));
    call('AddBlendShape','shift');
    call('AddBlendShapeFrame',1,75,array(1,3,1.25));
    const a=call('GetBlendShapeBuffer'),b0=call('GetBlendShapeBuffer',0);
    assert.deepEqual([a.id,a.count,a.stride,a.flags,a.mode],[b0.id,4,40,16,0]);
    const layout=call('GetBlendShapeBuffer',1);
    assert.deepEqual([layout.count,layout.stride,layout.flags,layout.mode],[45,4,16,0]);
    const shape=new Uint32Array(a.data.buffer),vertex=new Uint32Array(layout.data.buffer);
    assert.deepEqual([0,10,20,30].map(i=>shape[i]),[0,3,3,3]);
    assert.deepEqual([...vertex.slice(0,5)],[5,15,15,15,45]);
    assert.deepEqual([5,15,25,35].map(i=>vertex[i]),[0,0,1,2]);
    assert.equal(layout.view.getFloat32(26*4,true),1.25);
    assert.equal(layout.view.getFloat32(43*4,true),.5);
    s.compute.storage.release(a);
    assert.equal(s.compute.storage.requireBuffer(b0).id,b0.id);
    call('ClearBlendShapes');
    assert.throws(()=>s.compute.storage.requireBuffer(b0),/released/);
    assert.throws(()=>s.compute.storage.requireBuffer(layout),/released/);
});

test('rectangle-based sprite creation keeps vector space independent from its optional atlas',()=>{
    const {call,tex,s,set,n}=setup();
    const rect={x:0,y:0,width:72,height:96};
    const create=(...rest)=>s.call('Sprite','Create',null,[rect,center,12,...rest],'','Rect');
    for(const t of [null,tex(32,3)]){
        const sp=t?create(t):create();
        assert.equal(call(sp,'get_texture'),t);
        assert.deepEqual({...call(sp,'get_rect')},rect);
        assert.deepEqual(xy([call(sp,'get_pivot')]),[[36,48]]);
        const p=[{x:0,y:0},{x:72,y:0},{x:0,y:96}];
        call(sp,'OverrideGeometry',p,[0,1,2]);
        assert.deepEqual(xy(call(sp,'get_vertices')),[[-3,-4],[3,-4],[-3,4]]);
        assert.equal(call(sp,'get_bounds').size.x,6);
        assert.equal(call(sp,'get_bounds').size.y,8);
        set(sp);
        assert.equal(n.parts[0].mesh,sp.mesh);
        assert.equal(n.parts[0].texture??null,t?.id??null);
        if(t)assert.throws(()=>call(null,'Create',t,rect,center,12),/rectangle/);
    }
});
test('rectangle-based sprites reject invalid units and non-finite dimensions without publishing geometry',()=>{
    const {s}=setup();
    const create=(p,r)=>s.call('Sprite','Create',null,[r,center,p],'','Rect');
    assert.throws(()=>create(0,area),/positive/);
    assert.throws(()=>create(1,{...area,width:NaN}),/rectangle/);
    assert.throws(()=>create(1,{...area,height:-12}),/rectangle/);
});
