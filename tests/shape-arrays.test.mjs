import test from 'node:test';
import assert from 'node:assert/strict';
import {polyMath,polyScene} from '../tools/runtime.mjs';

const {v2}=polyMath();
const base={v:1,scale:100,offset:[0,0,0],rotation:[0,0,0,1],origin:[0,0,-1],dt:.02,aspect:1.5,fov:40};
function scene(){
    const shape={kind:'CustomCollider2D',center:[0,0,0],size:[1,1,1],d2:true,enabled:true,paths:[],custom:[],empty:true};
    const s=polyScene({...base,buffers:true,values:true,shapes2D:true,nodes:[{id:1,name:'Target',shapes:[shape]}]},[]);
    const group=s.call('PhysicsShapeGroup2D','.ctor',null,[]);
    const g=(name,...args)=>s.call('PhysicsShapeGroup2D',name,group,args);
    const c=s.find('Target').shapes[0].component;
    const raw=(name,...args)=>s.call('CustomCollider2D',name,c,args);
    const alloc=(n,stride=8)=>s.buffers.make('Unity.Collections.NativeArray`1',n,2,null,stride);
    const read=(a,i)=>s.buffers.get(a,i);
    const set=(a,i,p)=>s.buffers.put(a,i,p);
    g('AddCircle',v2(1,2),.5);
    g('AddEdges',[v2(2,3),v2(3,4)],1,1,v2(0,1),v2(4,5),.25);
    return {s,raw,g,read,set,alloc};
}
test('2D custom shape copies keep ghost vertices and support indexed replacement without aliasing',()=>{
    const {raw,g,alloc,read,set}=scene(),shapes=alloc(2,40),vertices=alloc(3);
    g('GetShapeData',shapes,vertices);
    assert.equal(read(shapes,1).vertexStartIndex,1);
    raw('SetCustomShapes',shapes,vertices);
    set(vertices,1,v2(7,8));
    raw('SetCustomShape',shapes,vertices,1,1);
    set(vertices,1,v2(-99,8));
    assert.equal(raw('GetCustomShapes',shapes,vertices),2);
    assert.equal(read(vertices,1).x,7);
    assert.equal(read(shapes,1).adjacentEnd.y,5);
    assert.equal(read(shapes,1).adjacentStart.y,1);
    assert.equal(read(shapes,0).radius,.5);
});
test('wrong output sizes and invalid vertex ranges fail before mutating colliders or arrays',()=>{
    const {raw,g,alloc,read,set}=scene(),shapes=alloc(2,40),vertices=alloc(3);
    for(const shift of [-1,1]){
        assert.throws(()=>g('GetShapeData',shapes,alloc(3+shift)));
        assert.throws(()=>g('GetShapeData',alloc(2+shift,40),vertices));
        assert.equal(read(shapes,0),null);assert.equal(read(vertices,0),null);
    }
    g('GetShapeData',shapes,vertices);
    raw('SetCustomShapes',shapes,vertices);
    set(vertices,0,v2(9,9));
    set(shapes,1,{...read(shapes,1),vertexStartIndex:2});
    assert.throws(()=>raw('SetCustomShapes',shapes,vertices));
    assert.throws(()=>raw('SetCustomShape',shapes,vertices,1,1));
    assert.throws(()=>raw('GetCustomShapes',shapes,alloc(4)));
    assert.equal(read(shapes,1).vertexStartIndex,2);
    raw('GetCustomShapes',shapes,vertices);
    assert.equal(read(vertices,0).x,1);
    assert.equal(read(shapes,1).vertexStartIndex,1);
});
