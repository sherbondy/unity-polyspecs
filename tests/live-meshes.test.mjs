import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';
import {pkg,polyMath,polyScene} from '../tools/runtime.mjs';

test('the recorded Unity loopback run reached the Lens observer through the edit and rebind sequence',()=>{
    const r=JSON.parse(readFileSync('Validation/live-geometry.json','utf8'));
    const observer=readFileSync('Validation/Interop/LiveGeometryTrace.js','utf8').trim();
    assert.equal(createHash('sha256').update(observer).digest('hex'),r.observer);
    assert.equal(r.transport,'Loopback');
    assert.equal(r.runner,'Unity Play Mode and Lens Studio Simulator');
    assert.equal(r.signatureVerified,true);
    assert(r.packageBytes>0&&r.packageBytes<=25_000_000);
    assert.equal(r.errors,0);
    assert.equal(r.vertices,4608);
    assert.equal(r.acknowledged,8);
    assert.equal(new Set(r.steps).size,r.acknowledged);
    assert.equal(r.steps.length,r.acknowledged);
    assert.equal(r.changedFrames,6);
    assert.equal(r.assetSnapshots,1);
    assert.equal(r.unnecessaryRestarts,0);
});

const live=['liveHands','live'].map(k=>readFileSync(pkg+'/Runtime~/'+k+'.js','utf8')).join('\n');
const base64=b=>Buffer.from(b).toString('base64');
function triangle(x=1,tint=false){
    const bytes=Buffer.alloc(48);
    if(tint){
        for(let j=0;j<3;j++){
            bytes.writeFloatLE(x,j*16+4);
            bytes.writeFloatLE(1,j*16+12);
        }
    }else{
        bytes.writeFloatLE(x,12);bytes.writeFloatLE(1,28);
        for(let j=0;j<3;j++)bytes.writeInt32LE(j,36+4*j);
    }
    return {n:3,name:tint?'Overlay':'Geometry',format:0,center:[.5,.5,0],size:[1,1,0],
        flags:tint?2052:0,layout:tint?[[3,0,4,0]]:[[0,0,3,0]],parts:tint?[]:[[3,0,0,0]],bytes:base64(bytes)};
}
function record(id,...args){
    const {bytes,...meta}=triangle(...args);
    return [id,meta,bytes];
}
function patch(id,offset,value){
    const [,meta]=record(id,1,id===1),bytes=Buffer.alloc(4);
    bytes.writeFloatLE(value);
    return [id,meta,[[offset,base64(bytes)]]];
}

function make(){
    const messages=[],logs=[];
    const socket={readyState:1,send:s=>messages.push(JSON.parse(s)),close(){this.readyState=3}};
    const scene={createSceneObject:()=>({setParent(){},getTransform:()=>({setLocalPosition(){}}),createComponent:()=>({textFill:{}}),destroy(){}})};
    const factory=runInNewContext(live+'\npolyLive',{polyMath,vec3:class{},vec4:class{},HorizontalAlignment:{},VerticalAlignment:{},
        global:{scene,deviceInfoSystem:{isEditor:()=>true}},script:{getSceneObject(){}},isNull:()=>false,
        require:()=>({createWebSocket:()=>socket})});
    let s;
    const app=factory({endpoint:'ws://127.0.0.1',key:'unit'},d=>s=polyScene(d,[],{
        bytes:b=>new Uint8Array(Buffer.from(b,'base64')),sync(){}
    }),s=>logs.push(s),()=>{});
    const send=message=>socket.onmessage({data:JSON.stringify({v:1,...message})});
    const base={filter:true,kind:'MeshRenderer',liveFilter:0};
    const doc={v:1,mutableMeshes:[triangle(),triangle(1,true)],nodes:[
        {...base,id:1,filterMesh:0,vertexStream:1,liveStream:1},{...base,id:2,filterMesh:0},{...base,id:3}
    ]};
    socket.onopen();send({t:'ready',report:true});
    const mount=e=>send({t:'chunk',i:0,n:1,e,data:JSON.stringify(doc)});
    mount(3);assert.equal(messages.at(-1).t,'mounted',logs.join(' '));
    const frame=(seq,meshes)=>({v:1,t:'frame',s:seq,e:3,changes:[],meshes});
    const split=(f,count=3)=>{
        const text=JSON.stringify(f),size=Math.ceil(text.length/count);
        return Array.from({length:count},(_,i)=>({t:'frame',s:f.s,e:f.e,i,n:count,data:text.slice(i*size,(i+1)*size)}));
    };
    return {app,s,logs,socket,send,frame,mount,split,messages};
}

test('large vertex edits commit once, refresh a shared filter and retain renderer-local colors',()=>{
    const {s,send,frame,split,messages,socket}=make();
    const draw=id=>s.meshes.draws(s.map[id])[0].mesh;
    assert.equal(draw(1).colors[0].g,1);
    assert.equal(draw(2).colors.length,0);
    const parts=split(frame(1,[record(0,2),record(1,.25,true)]));
    send(parts[0]);send(parts[1]);
    assert.equal(draw(1).vertices[1].x,1);
    assert.equal(draw(1).colors[0].g,1);
    assert.equal(s.map[3].drawMesh,undefined);
    send(parts[2]);
    assert.equal(draw(1).colors[0].g,.25);
    assert.equal(draw(2).vertices[1].x,2);
    assert.equal(draw(3),draw(2));
    send(frame(2,[patch(0,12,-3),patch(1,4,.5)]));
    assert.equal(draw(1).vertices[1].x,-3);
    assert.equal(draw(1).colors[0].g,.5);
    assert.equal(draw(2).colors.length,0);
    assert.equal(draw(3).vertices[1].x,-3);
    assert.equal(socket.readyState,1);
    assert.equal(messages.filter(m=>m.t==='mounted').length,1);
});

test('missing, repeated and mismatched fragments request a fresh snapshot and preserve the last geometry',()=>{
    for(const kind of ['missing','repeat','gap','epoch','size','unframed','nested','body','length']){
        const {s,send,frame,split,messages}=make();
        const f=frame(1,[record(0,2)]);
        if(kind==='nested')f.i=0;
        const parts=split(f);
        if(kind==='body')parts[0].data=parts[0].data.replace('"e":3','"e":9');
        if(kind==='length')parts[0].n=1025;
        if(kind==='size')parts[0].data='x'.repeat(32769);
        if(kind!=='missing')send(parts[0]);
        if(kind==='epoch')parts[1].e++;
        if(kind==='unframed')send(frame(1,[]));
        if(kind==='repeat')send(parts[0]);
        if(kind!=='gap')send(parts[1]);
        send(parts[2]);
        assert.equal(messages.at(-1).t,'resync',kind);
        assert.equal(s.map[2].drawMesh.mesh.vertices[1].x,1,kind);
    }
});

test('mesh patches are scoped to an epoch and rejected batches never partially update another filter',()=>{
    for(const problem of ['previous','slot','bounds','overlap','duplicate','restart']){
        const {s,send,frame,messages,mount}=make();
        if(problem!=='previous')send(frame(1,[record(0,2),record(1,.25,true)]));
        const bad=patch(1,4,.75);
        if(problem==='slot')bad[0]=2;
        if(problem==='bounds')bad[2][0][0]=47;
        if(problem==='overlap')bad[2].push(bad[2][0]);
        if(problem==='duplicate')bad[0]=0;
        if(problem==='restart')mount(4);
        send({...frame(problem==='previous'||problem==='restart'?1:2,[record(0,3),bad]),e:problem==='restart'?4:3});
        assert.equal(messages.at(-1).t,'resync',problem);
        assert.equal(s.map[2].drawMesh.mesh.vertices[1].x,problem==='previous'?1:2);
    }
});
