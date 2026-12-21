import test from 'node:test';
import assert from 'node:assert/strict';
import {polyMath,polyScene} from '../tools/runtime.mjs';
const {v}=polyMath();
function scene(){
    const s=polyScene({v:1,scale:100,collisionMeshes:[],mutableMeshes:[],cooking:true,
        types:{Controller:{}},physicsVersion:67,nodes:[{id:1,name:'Actor',p:[0,0,2],
        scripts:[{type:'Controller',enabled:true,fields:{}}]}]},[]);
    const n=s.map[1];
    const add=type=>s.call('GameObject','AddComponent',n.components.GameObject,[],type);
    const destroy=(c,immediate=false)=>s.call('Object',immediate?'DestroyImmediate':'Destroy',null,[c]);
    const hit=()=>s.physics.cast({origin:v(),direction:v(0,0,1)},10,-1,0)[0]?.collider||null;
    return {s,n,add,destroy,hit};
}
test('Deferred Collider removal keeps the old fixture queryable for the caller and leaves its replacement live',()=>{
    const {s,n,add,destroy,hit}=scene();
    const a=add('BoxCollider');
    assert.equal(hit(),a);
    destroy(a);
    destroy(a);
    assert.equal(hit(),a);
    assert.equal(s.component(n,'Collider'),a);
    const b=add('BoxCollider');
    assert.notEqual(a,b);
    s.tick(1/60);
    assert.equal(a.$dead,true);
    assert.equal(n.shapes.length,1);
    assert.equal(s.component(n,'Collider'),b);
    assert.equal(hit(),b);
    assert.equal(n.scripts[0].$enabled,true);
    destroy(b,true);
    assert.equal(hit(),null);
    assert.equal(s.component(n,'BoxCollider'),null);
    assert(!n.dead&&n.scripts[0].$enabled);
});
test('Removing a single live MeshCollider drops its cooked reference and retains the other user',()=>{
    const {s,n,add,destroy}=scene();
    const m=s.meshes.create('Probe');
    s.call('Mesh','set_vertices',m,[[v(),v(0,1),v(1,0)]]);
    s.call('Mesh','set_triangles',m,[[0,1,2]]);
    const first=add('MeshCollider');
    s.call('MeshCollider','set_sharedMesh',first,[m]);
    const clone=s.call('Object','Instantiate',null,[n.components.GameObject]);
    const second=s.component(clone.$node,'MeshCollider');
    const geom=first.shape.cooked;
    assert.equal(geom.users.size,2);
    destroy(first,true);
    assert.equal(geom.users.size,1);
    assert.equal(second.shape.cooked,geom);
    assert(!geom.users.has(first.shape));
    destroy(second);
    assert(geom.users.has(second.shape));
    s.tick(1/60);
    assert.equal(geom.users.size,0);
    assert.equal(n.shapes.length,0);
});
for(const suffix of ['','2D'])test('Rigidbody'+suffix+' and its colliders have independent lifetimes',()=>{
    const {s,n,add,destroy}=scene();
    const k='Rigidbody'+suffix,box='BoxCollider'+suffix;
    const body=add(k),fixture=add(box);
    destroy(body);
    assert.equal(s.component(n,k),body);
    s.tick(1/60);
    assert.equal(s.component(n,k),null);
    assert.equal(s.component(n,box),fixture);
    const fresh=add(k);
    assert.notEqual(fresh,body);
    destroy(fixture);
    destroy(fixture,true);
    const other=add(box);
    s.tick(1/60);
    assert.equal(s.component(n,k),fresh);
    assert.equal(s.component(n,box),other);
    assert.equal(n.scripts[0].$enabled,true);
});
