import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyMath,polyScene} from '../tools/runtime.mjs';

const {v2}=polyMath();
const base={v:1,scale:100,offset:[0,0,0],rotation:[0,0,0,1],origin:[0,0,-1],dt:.02,aspect:1.5,fov:40};
function setup(extra={}){
    const shape={kind:'PolygonCollider2D',center:[0,0,0],size:[1,1,1],d2:true,enabled:true,paths:[],empty:true};
    const s=polyScene({...base,values:true,queries2D:true,shapes2D:true,polygons:true,nodes:[{id:1,name:'Ring',shapes:[shape]}],...extra},[]);
    const c=s.find('Ring').shapes[0].component;
    const call=(name,...args)=>s.call('PolygonCollider2D',name,c,args);
    const hit=(x,y)=>+!!s.call('Collider2D','OverlapPoint',c,[v2(x,y)]);
    const load=paths=>{
        call('set_pathCount',paths.length);
        for(const [i,p] of paths.entries())call('SetPath',i,p.map(([x,y])=>v2(x,y)));
    };
    return {c,s,call,hit,load};
}
const box=r=>[[-r,-r],[r,-r],[r,r],[-r,r]];
function area(path){
    let sum=0;
    for(let i=0,j=path.length-2;i<path.length;j=i,i+=2)sum+=path[j]*path[i+1]-path[i]*path[j+1];
    return sum/2;
}
test('PolygonCollider2D fills nested, overlapping and crossed regions by parity for either winding',()=>{
    const outer=box(2),hole=box(1),island=box(.3),shifted=[[0,-1],[3,-1],[3,1],[0,1]];
    const cases=[
        [[outer,hole],12,'0010000'],[[outer,[...hole].reverse()],12,'0010000'],
        [[outer,hole,island],12.36,'1010010'],
        [[outer,shifted],14,'1001010'],[[outer,[...shifted].reverse()],14,'1001010'],
        [[outer,outer],0,'0000000'],
        [[[[0,0],[1,1],[0,1],[1,0]]],.5,'1100001']
    ];
    const {c,call,hit,load}=setup();
    for(const [paths,total,pattern] of cases)for(const mode of [0,1]){
        load(paths);
        call('set_useDelaunayMesh',mode);
        assert.equal(call('get_useDelaunayMesh'),mode);
        const points=[[0,0],[.5,.5],[1.5,.1],[2.25,.2],[3.3,.1],[-.25,-.25],[.8,.8]];
        assert.equal(points.map(([x,y])=>hit(x,y)).join(''),pattern);
        const cells=c.shape.pieces;
        assert(cells.every(p=>p.length>=6&&p.length<=16&&area(p)>0));
        assert(Math.abs(cells.reduce((s,p)=>s+area(p),0)-total)<1e-5);
    }
    call('set_pathCount',0);assert.equal(hit(0,0),0);
});
test('primitive paths start on the positive Y axis, keep local offsets and do not alias their output',()=>{
    const {call,hit}=setup();
    assert.equal(call('get_useDelaunayMesh'),1);
    // Use the observed Unity float stream. The analytic double-precision
    // circle misses accumulated angle rounding on long paths.
    const {reference,phases}=JSON.parse(readFileSync('Validation/simulator/polygonpaths.json')).comparison;
    const data=Buffer.from(reference,'base64');
    let offset=phases[5][1];
    for(const n of [3,4,5,6,7,8,9,10,12,16,31,64,128]){
        call('CreatePrimitive',n,v2(2,3),v2(.1,-.2));
        const p=call('GetPath',0);
        assert.equal(p.length,n);
        assert.equal(hit(.1,-.2),1);
        for(let i=0;i<n;i++){
            if(n<=64){
                assert(Math.abs(p[i].x-data.readFloatLE(offset++*4))<2e-7);
                assert(Math.abs(p[i].y-data.readFloatLE(offset++*4))<2e-7);
            }
            const a=(p[i].x-.1)/2,b=(p[i].y+.2)/3;
            assert(Math.abs(a*a+b*b-1)<5e-7);
            const next=p[(i+1)%n];
            assert(a*(next.y+.2)/3-b*(next.x-.1)/2>0);
        }
        if(n<=64)offset+=15; // Coverage records 11 probes and two vectors.
        p[0].x=17;
        assert(Math.abs(call('GetPath',0)[0].x-.1)<1e-6);
    }
    assert.equal(offset,phases[6][1]);
    assert.throws(()=>call('CreatePrimitive',2,v2(1,1),v2()));
    assert.equal(call('GetPath',0).length,128);
});

test('sprite masks honor alpha, winding, pivot, overrides and the default pentagon after a failed build',()=>{
    const {s,call,hit}=setup({pixels:true,spriteAPI:true});
    const t=s.call('Texture2D','.ctor',null,[64,64,4,false]);
    const image=s.call('Sprite','Create',null,[t,{x:0,y:0,width:64,height:64},v2(.5,.5),16,0,0]);
    const pixels=s.pixels.prepare(t).data;
    pixels.fill(0);
    assert.equal(call('CreateFromSprite',image,.25,0,1),0);
    assert.equal(call('GetPath',0).length,5);
    for(let y=8;y<56;y++)for(let x=8;x<56;x++){
        if(x<19||x>=45||y<19||y>=45)pixels[(y*64+x)*4+3]=x<40?255:200;
    }
    const build=(alpha,holes,prefer=1)=>call('CreateFromSprite',image,1,alpha,holes,prefer);
    assert.equal(build(199,1),1);
    assert.equal(call('get_pathCount'),2);
    assert.equal(hit(0,0),0);assert.equal(hit(1,0),1);
    assert.equal(build(199,0),1);
    assert.equal(call('get_pathCount'),1);
    assert.equal(hit(0,0),1);
    assert.equal(build(200,1),1);
    assert.equal(hit(1,0),0);assert.equal(hit(-1,0),1);
    s.call('Sprite','OverridePhysicsOutline',image,[[[v2(30,30),v2(34,30),v2(32,34)]]]);
    assert.equal(build(200,1),1);
    assert.equal(hit(0,0),1);assert.equal(hit(-1,0),0);
    assert.equal(build(200,1,0),1);
    assert.equal(hit(0,0),0);assert.equal(hit(-1,0),1);
});
test('Edge reset restores geometry, filtering, mass properties and adjacencies on the same disabled collider',()=>{
    const edge={d2:true,kind:'EdgeCollider2D',lines:true,enabled:false,trigger:true,center:[1,2,0],size:[1,1,1],
        useStart:true,useEnd:true,start:[-1,1],end:[1,-2],paths:[[1,0,1,1,0,1]],edge:.2,material2D:{friction:.5},
        include:24,exclude:2,priority:5,send:4,receive:30,callbacks:33,capture:1,density:7,effector:true};
    const {s,c}=setup({nodes:[{id:1,name:'Ring',shapes:[edge]}]});
    const call=(name,...args)=>s.call('EdgeCollider2D',name,c,args);
    call('Reset');
    assert.equal(s.find('Ring').shapes[0].component,c);
    assert.deepEqual(Array.from(call('get_points'),p=>[p.x,p.y]),[[-.5,0],[.5,0]]);
    for(const key of ['offset','adjacentStartPoint','adjacentEndPoint'])assert.deepEqual(call('get_'+key),v2());
    const values={density:1,pointCount:2,edgeCount:1,edgeRadius:0,useAdjacentStartPoint:0,useAdjacentEndPoint:0,enabled:0,
        isTrigger:0,sharedMaterial:null,usedByEffector:0,includeLayers:0,excludeLayers:0,layerOverridePriority:0,
        forceSendLayers:-1,forceReceiveLayers:-1,contactCaptureLayers:-1,callbackLayers:-1};
    for(const [key,value] of Object.entries(values))assert.equal(call('get_'+key),value,key);
    call('set_enabled',1);
    call('Reset');
    assert.equal(call('get_enabled'),1);
    assert.equal(call('get_shapeCount'),1);
});
test('Invalid indexed paths expose the managed range exception and leave existing paths alone',()=>{
    const {call,load}=setup();
    load([box(1)]);
    for(const [name,i] of [['GetPath',-1],['GetPath',1],['SetPath',-1]])
        assert.throws(()=>call(name,i,[]),{$type:'System.ArgumentOutOfRangeException'});
    call('SetPath',1,[]);
    assert.equal(call('get_pathCount'),1);
    assert.equal(call('GetTotalPointCount'),4);
});
