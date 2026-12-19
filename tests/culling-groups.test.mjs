import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const {v}=polyMath();

function lab(){
    const lens=()=>({ortho:true,aspect:1,near:.25,far:30,size:4});
    const s=polyScene({v:1,hasDisplay:true,renderHooks:true,cullingGroups:true,targets:{},camera:1,
        scale:100,aspect:1,nodes:[
        {id:1,camera:true,name:'Viewer',projection:lens()},
        {id:2,name:'Reference'},
        {id:3,camera:true,name:'Map',projection:lens(),p:[9,0,0]}]},[]);
    const group=()=>s.call('CullingGroup','.ctor',null,[]);
    const call=(g,name,...args)=>s.call('CullingGroup',name,g,args);
    const sphere=(x,z,r=.5)=>s.call('BoundingSphere','.ctor',null,[v(x,0,z),r]);
    const g=group(),c=(name,...a)=>call(g,name,...a);
    const query=(...a)=>s.call('CullingGroup','QueryIndices',g,a,'',typeof a[0]==='boolean'?'System.Boolean':'System.Int32');
    const event=(e,name)=>s.call('CullingGroupEvent','get_'+name,e,[]);
    const anchor=s.map[2].components.Transform;
    const viewer=s.map[1].components.Camera,map=s.map[3].components.Camera;
    for(const camera of [viewer,map]){
        const target=s.call('RenderTexture','.ctor',null,[64,64,16]);
        s.call('Camera','set_targetTexture',camera,[target]);
    }
    const move=(i,p)=>s.call('Transform','set_position',s.map[i].components.Transform,[p]);
    const draw=(camera=viewer)=>s.call('Camera','Render',camera,[]);
    const tick=()=>s.tick(1/60);
    const readings=(n,subject=g)=>Array.from({length:n},(_,i)=>
        128*call(subject,'IsVisible',i)+call(subject,'GetDistance',i));
    return {s,g,c,group,call,query,sphere,event,draw,move,readings,viewer,map,anchor,tick};
}

test('a query page visits only the input range, including hidden spheres at the far threshold',()=>{
    const {c,sphere,draw,viewer,query,readings}=lab();
    const entries=[.25,1,1.001,1.5,2,2.25,2.5,3,3.5,4,8,31,-2].map(z=>sphere(0,z));
    c('set_targetCamera',viewer);
    c('SetBoundingSpheres',entries);
    const output=new Array(16).fill(-1);
    assert.equal(query(false,output,0),13);
    assert.equal(query(true,output,0),0);
    const bands=[.5,1.5,3.5];
    c('SetBoundingDistances',bands);
    bands[0]=2;
    draw();
    assert.deepEqual(readings(13),[128,128,129,129,129,130,130,130,130,130,3,3,1]);
    const page=[-1,-1,-1,-1];
    assert.equal(query(true,page,3),4);
    assert.deepEqual(page,[3,4,5,6]);
    assert.equal(query(3,page,0),0);
    assert.deepEqual(page,[3,4,5,6]);
    assert.equal(query(false,3,page,8),2);
    assert.deepEqual(page,[10,11,5,6]);
    assert.equal(query(false,page,7),1);
    assert.equal(query(1,output,0),4);
    assert.deepEqual(output.slice(0,4),[2,3,4,12]);
    assert.equal(query(true,1,output,3),2);
    assert.deepEqual(output.slice(0,2),[3,4]);
    assert.equal(query(false,[],0),0);
    assert.equal(query(false,output,99),0);
    assert.throws(()=>query(true,null,0));
    assert.throws(()=>query(1,output,-1));
});

test('the chosen camera drives visibility, with a separate world-space reference for distance',()=>{
    const {s,g,c,call,sphere,draw,viewer,map,group,move,readings,anchor,tick}=lab();
    const points=[sphere(0,1),sphere(9,2),sphere(0,-2)];
    const other=group();
    c('SetBoundingSpheres',points);
    c('SetBoundingDistances',[1,4,Infinity]);
    call(other,'SetBoundingSpheres',points);
    call(other,'set_targetCamera',map);
    move(3,v(9,0,0));
    draw(viewer);
    assert.deepEqual(readings(3),[0,2,1]);
    assert.deepEqual(readings(3,other),[0,0,0]);
    c('set_targetCamera',viewer);
    draw();
    assert.deepEqual(readings(3),[128,2,1]);
    draw(map);
    assert.deepEqual(readings(3,other),[0,128,0]);
    assert.deepEqual(readings(3),[128,2,1]);
    c('SetDistanceReferencePoint',anchor);
    move(2,v(9,0,2));
    tick();
    assert.deepEqual(readings(3),[130,0,2]);
    c('set_enabled',0);
    move(1,v(9,0,0));
    draw();
    assert.deepEqual(readings(3),[130,0,2]);
    c('set_enabled',1);
    draw();
    assert.deepEqual(readings(3),[2,128,2]);
    c('SetDistanceReferencePoint',v(0,0,0));
    draw();
    assert.deepEqual(readings(3),[0,130,1]);
    assert.equal(s.culling.count(),2);
    c('Dispose');
    call(other,'Dispose');
    assert.equal(s.culling.count(),0);
    assert.throws(()=>call(g,'GetDistance',0));
    tick();
});

test('a pool can shrink, expand, swap a marker and reuse the backing array',()=>{
    const {s,c,sphere,draw,viewer,readings,event}=lab();
    const changes=[];
    const markers=[sphere(0,2),sphere(1,5),sphere(0,-2)];
    c('SetBoundingSpheres',markers);
    c('SetBoundingDistances',[3,10]);
    c('set_targetCamera',viewer);
    c('set_onStateChanged',{$nativeDelegate:e=>changes.push(['index','isVisible','wasVisible',
        'hasBecomeVisible','hasBecomeInvisible','currentDistance','previousDistance'].map(k=>event(e,k)))});
    draw();
    draw();
    assert.deepEqual(changes,[[0,1,0,1,0,0,0],[1,1,0,1,0,1,0]]);
    changes.length=0;
    markers[0].position=v(0,0,6);
    markers[1]=s.call('BoundingSphere','.ctor',null,[{x:9,y:0,z:5,w:.1}]);
    draw();
    assert.deepEqual(changes,[[0,1,1,0,0,1,0],[1,0,1,0,1,2,1]]);
    changes.length=0;
    c('SetBoundingSphereCount',1);
    assert.throws(()=>c('GetDistance',1));
    c('SetBoundingSpheres',markers);
    assert.deepEqual(readings(3),[129,0,0]);
    draw();
    assert.deepEqual(changes,[[1,0,0,0,0,2,0]]);
    c('EraseSwapBack',0);
    assert.deepEqual(readings(2),[0,2]);
    assert.equal(markers[0].position.z,-2);
    assert.notEqual(markers[0],markers[2]);
    assert.throws(()=>c('IsVisible',2));
    c('set_onStateChanged',null);
    changes.length=0;
    c('SetBoundingSpheres',[sphere(0,2)]);
    draw();
    assert.deepEqual(readings(1),[128]);
    assert.deepEqual(changes,[]);
    assert.throws(()=>c('EraseSwapBack',1));
    assert.throws(()=>c('SetBoundingSphereCount',2));
    assert.throws(()=>c('SetBoundingDistances',[9,1]));
    c('SetBoundingSpheres',[]);
    draw();
});

test('callback disposal removes remaining events and a replacement joins the next pass',()=>{
    const {s,c,call,sphere,group,draw,viewer,readings}=lab();
    const entries=[sphere(0,1),sphere(0,2)];
    let seen=0,replacement;
    c('SetBoundingSpheres',entries);
    c('set_targetCamera',viewer);
    c('set_onStateChanged',{$nativeDelegate:()=>{
        seen++;
        c('Dispose');
        replacement=group();
        call(replacement,'SetBoundingSpheres',entries);
        call(replacement,'set_targetCamera',viewer);
    }});
    draw();
    assert.equal(seen,1);
    assert.equal(s.culling.count(),1);
    assert.deepEqual(readings(2,replacement),[0,0]);
    draw();
    assert.deepEqual(readings(2,replacement),[128,128]);
});
