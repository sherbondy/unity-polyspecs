import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const M=polyMath(),{v,copy}=M;
const collider={result2D:'Collider2D',stride:8},ray={result2D:'RaycastHit2D',stride:32};
function sample(attached=false){
    const base={scale:100,offset:[0,0,0],rotation:[0,0,0,1],origin:[0,0,-1],dt:.02,aspect:1.5,fov:40};
    const source={...base,index:0,name:'Main',path:'Assets/Main.unity'};
    const target={...base,index:1,name:'Other',path:'Assets/Other.unity'};
    const shape={kind:'BoxCollider2D',center:[0,0,0],size:[1,1,1],enabled:true,d2:true};
    const nodes=['Main','Other','Neighbor'].map((name,i)=>({id:i+1,name,scene:i?1:0,shapes:[shape]}));
    if(attached)for(const n of nodes)n.body={d2:true,kinematic:true,bodyType:1,mass:1,
        velocity:[0,0,0],angular:[0,0,0]};
    const s=polyScene({...source,v:1,scenePhysics:true,queries2D:true,buffers:true,nodes,scenes:[source,target]},[]);
    const manager=(name,...args)=>s.call('SceneManagement.SceneManager',name,null,args);
    const shared=s.call('Physics2D','get_defaultPhysicsScene',null,[]);
    const f=s.call('ContactFilter2D','get_noFilter',null,[]);
    const alloc=(type,name,x,args,k=collider)=>s.call(type,name,x,args,null,null,k);
    const array=(x,key,...a)=>s.call('ColliderArray2D',key,x,a);
    const inWorld=(w,loc,a)=>alloc('PhysicsScene2D','OverlapPoint',w,[loc,f,a]);
    const other=()=>{
        manager('LoadSceneAsync','Other',{loadSceneMode:1,localPhysicsMode:1});
        s.tick(.02);s.tick(.02);
        return s.call('PhysicsSceneExtensions2D','GetPhysicsScene2D',null,[manager('GetSceneByName','Other')]);
    };
    return {s,manager,shared,other,f,alloc,array,inWorld};
}

test('allocated collider collections have independent contents, shared handle lifetime and checked enumeration',()=>{
    const {s,shared,inWorld,array}=sample();
    const results=inWorld(shared,v(),4),alias=copy(results),temporary=inWorld(shared,v(),2);
    assert.equal(array(results,'get_Length'),1);
    assert.equal(array(results,'get_Item',0).$node.name,'Main');
    assert.throws(()=>array(results,'get_Item',1));
    const it=array(results,'GetEnumerator');
    assert(it.$hostNext());
    assert.equal(it.current,array(results,'get_Item',0));
    assert(!it.$hostNext());
    const none=inWorld(shared,v(10,0),4);
    assert.equal(array(none,'get_Length'),0);
    assert(!array(none,'GetEnumerator').$hostNext());
    array(none,'Dispose');
    assert.throws(()=>inWorld(shared,v(),0));
    s.tick(.02);
    assert.throws(()=>array(temporary,'get_Item',0));
    assert.equal(array(alias,'get_Length'),1);
    array(results,'Dispose');
    assert.throws(()=>array(alias,'get_Item',0));
    assert.throws(()=>it.$hostNext());
});

test('Posed overlap needs a Rigidbody2D even for an owned result',()=>{
    const {other,f,alloc,array,inWorld}=sample(),local=other();
    const c=array(inWorld(local,v(),2),'get_Item',0);
    for(const api of ['Physics2D','PhysicsScene2D']){
        assert.equal(array(alloc(api,'OverlapCollider',null,[c,f,2]),'get_Length'),1);
        assert.throws(()=>alloc(api,'OverlapCollider',null,[v(),0,c,f,2]),
            e=>e.$type==='System.InvalidOperationException'&&e.message.includes('Rigidbody2D'));
    }
});
test('owned overlap and cast overloads preserve scene, posed source, filters and distance',()=>{
    const {s,shared,other,f,alloc,array,inWorld}=sample(true),local=other();
    const hits=inWorld(local,v(),2),c=array(hits,'get_Item',0);
    assert.equal(array(hits,'get_Length'),2);
    assert.equal(array(inWorld(shared,v(),2),'get_Length'),1);
    for(const api of ['Physics2D','PhysicsScene2D']){
        for(const args of [[c,f,2],[v(),0,c,f,2]]){
            const items=alloc(api,'OverlapCollider',null,args);
            assert.equal(array(items,'get_Length'),1);
            assert.notEqual(array(items,'get_Item',0),c);
            assert.notEqual(array(items,'get_Item',0).$node.name,'Main');
        }
    }
    const org=v(-3,0),d=v(1,0);
    const native=alloc('PhysicsScene2D','Raycast',local,[org,d,5,f,2],ray);
    assert.equal(s.buffers.count(native),2);
    const hit=s.buffers.get(native,0);
    assert.equal(hit.distance,2.5);hit.distance=44;
    assert.equal(s.buffers.get(native,0).distance,2.5);
    const none=alloc('Physics2D','Raycast',null,[org,d,f,2,4],ray);
    assert.equal(s.buffers.count(none),0);
    assert.equal(s.buffers.call(none.$type,'get_IsCreated',none,[]),0);
    const it=s.buffers.call(none.$type,'GetEnumerator',none,[]);
    assert.equal(s.buffers.call(it.$type,'MoveNext',it,[]),0);
    const narrow={...f,useLayerMask:1,layerMask:0};
    assert.equal(s.buffers.count(alloc('Physics2D','Raycast',null,[org,d,narrow,10,2],ray)),0);
    assert.equal(s.buffers.count(alloc('Physics2D','Raycast',null,[org,d,f,10,2],ray)),1);
});
test('Attachment outputs apply trigger filtering before truncation for arrays, lists and ColliderArray2D',()=>{
    const base={v:1,scale:100,offset:[0,0,0],rotation:[0,0,0,1],origin:[0,0,-1],dt:.02,aspect:1.5,fov:40};
    const wall={kind:'BoxCollider2D',center:[0,0,0],size:[1,1,1],d2:true,enabled:true,attachment:1};
    const sensor={...wall,trigger:true,attachment:0};
    const body={d2:true,bodyType:1,kinematic:true,mass:1,velocity:[0,0,0],angular:[0,0,0]};
    const s=polyScene({...base,buffers:true,queries2D:true,nodes:[{id:1,name:'Rig',body,shapes:[wall,sensor]}]},[]);
    const n=s.find('Rig'),b=s.component(n,'Rigidbody2D');
    const [solid,trigger]=n.shapes.map(x=>x.component);
    const read=(args,k)=>s.call('Rigidbody2D','GetAttachedColliders',b,args,null,null,k);
    const list=[solid],fixed=[null];
    assert.equal(read([list],true),2);
    assert(list[0]===trigger&&list[1]===solid);
    assert.equal(read([list,0],true),1);
    assert(list.length===1&&list[0]===solid);
    assert.equal(read([fixed,1],false),1);
    assert(fixed[0]===trigger);
    assert.equal(read([fixed,0],false),1);
    assert(fixed[0]===solid);
    for(const triggers of [0,1]){
        const out=read([triggers,2],collider);
        const get=(name,...args)=>s.call('ColliderArray2D',name,out,args);
        assert.equal(get('get_Length'),triggers+1);
        assert(get('get_Item',0)===(triggers?trigger:solid));
        get('Dispose');
    }
});
