import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyIslands} from '../tools/islands-evidence.mjs';
import {polyScene,polyMath} from '../tools/runtime.mjs';

test('the signed Lens preserves every scene query and intermediate simulation pose',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/physicsworlds.json'));
    assert(verifyIslands(proof)<=.00001);
    const q=proof.comparison;
    const b=Buffer.from(q.reference,'base64');
    b.writeFloatLE(1/32,4*33);
    assert.throws(()=>verifyIslands({...proof,comparison:{...q,reference:b.toString('base64'),simulator:b.toString('base64')}}));
});

function setup(){
    const base={scale:100,offset:[0,0,0],rotation:[0,0,0,1],origin:[0,0,-1],dt:.02,aspect:1.5,fov:40};
    const source={...base,index:0,name:'Main',path:'Assets/Main.unity'};
    const target={...base,index:1,name:'Other',path:'Assets/Other.unity'};
    const shape={kind:'BoxCollider',center:[0,0,0],size:[1,1,1],enabled:true};
    const nodes=[{id:1,name:'Main cube',scene:0,shapes:[shape]},
        {id:2,name:'Other cube',scene:1,shapes:[shape]},
        {id:3,name:'Other plane',scene:1,shapes:[{...shape,kind:'BoxCollider2D',d2:true}]}];
    const s=polyScene({...source,v:1,scenePhysics:true,queries2D:true,nodes,scenes:[source,target]},[]);
    const manager=(name,...args)=>s.call('SceneManagement.SceneManager',name,null,args);
    const scene=(key,two=false)=>two?s.call('PhysicsSceneExtensions2D','GetPhysicsScene2D',null,[key]):
        s.call('PhysicsSceneExtensions','GetPhysicsScene',null,[key]);
    const call=(world,name,...args)=>s.call(world.$type,name,world,args);
    const flush=()=>{s.tick(.02);s.tick(.02)};
    return {s,manager,scene,call,flush};
}
test('only dimensions requested in LoadSceneParameters get their own query domain',()=>{
    const {v}=polyMath();
    for(const mode of [0,1,2,3]){
        const {s,manager,scene,call,flush}=setup();
        const main=manager('GetActiveScene');
        const op=manager('LoadSceneAsync','Other',{loadSceneMode:1,localPhysicsMode:mode});
        flush();
        assert.equal(op.isDone,1);
        const other=manager('GetSceneByName','Other');
        for(const two of [true,false]){
            const left=scene(main,two),right=scene(other,two);
            const local=!!(mode&(two?1:2));
            assert.equal(!!call(left,'Equals',right),!local);
            assert.equal(!!call(left,'IsEmpty'),two&&local);
            if(two){
                assert.equal(call(right,'OverlapPoint',v()).$node.id,3);
                assert.equal(!!call(left,'OverlapPoint',v()),!local);
            }else{
                const buf=[null,null,null];
                assert.equal(call(right,'Raycast',v(-2),v(1),buf,4),local?1:2);
                if(local)assert.equal(buf[0].collider.$node.id,2);
                assert.equal(s.physics.all(false).length,local?1:2);
            }
        }
        const p=scene(other);
        manager('UnloadSceneAsync',other);
        flush();
        assert.equal(!!call(p,'IsValid'),!(mode&2));
        assert.equal(s.physics.all(false).length,1);
    }
});
test('stale handles fail closed and a nested or throwing query restores its caller',()=>{
    const {s,manager,scene,call,flush}=setup();
    const add=()=>manager('CreateScene','Prediction',{localPhysicsMode:3});
    const a=add(),old=scene(a),two=scene(a,true);
    assert.throws(()=>s.physics.query(old.domain,()=>s.physics.query(0,()=>{
        assert.equal(s.physics.all(false).length,1);
        throw Error('stop');
    })),/stop/);
    assert.equal(s.physics.all(false).length,1);
    manager('UnloadSceneAsync',a);flush();
    const b=add(),fresh=scene(b);
    assert.equal(old.index,fresh.index);
    assert.notEqual(old.version,fresh.version);
    for(const handle of [old,two]){
        assert.equal(call(handle,'IsValid'),0);
        assert.throws(()=>call(handle,'Simulate',.01));
    }
    assert.equal(call(fresh,'IsValid'),1);
    assert.equal(call(fresh,'IsEmpty'),1);
});

test('Queued scene loads capture their 3D world even after the scope is disposed and another scope starts',()=>{
    const {v}=polyMath(),{s,manager,scene,call,flush}=setup();
    const scope=h=>s.call('PhysicsSceneLoadScope','.ctor',null,[h]);
    const a=manager('CreateScene','Forecast',{localPhysicsMode:3});
    const b=manager('CreateScene','Practice',{localPhysicsMode:2});
    const left=scene(a),right=scene(b),owner=scene(a,true);
    const inner=scope(right);
    assert.throws(()=>scope(left),/previous scope/i);
    assert.equal(call(right,'Equals',call(inner,'get_scene')),1);
    const held=manager('LoadSceneAsync','Other',{loadSceneMode:1,localPhysicsMode:1});
    held.allowSceneActivation=0;
    s.release(inner);
    assert.equal(call(call(inner,'get_scene'),'IsValid'),0);
    const outer=scope(left);
    const next=manager('LoadSceneAsync','Other',1);
    s.release(outer);
    flush();
    assert.equal(held.isDone,0);assert.equal(next.isDone,0);
    held.allowSceneActivation=1;
    flush();flush();
    assert.equal(held.isDone,1);assert.equal(next.isDone,1);
    const planar=scene(held.scene,true);
    assert.equal(call(planar,'Equals',owner),0);
    assert.equal(call(scene(held.scene),'Equals',right),1);
    assert.equal(call(scene(next.scene),'Equals',left),1);
    manager('UnloadSceneAsync',a);flush();
    assert.equal(call(owner,'IsValid'),0);
    assert.equal(call(left,'IsValid'),1);
    assert.equal(call(left,'Raycast',v(-2),v(1),[null,null,null],4),1);
    manager('UnloadSceneAsync',next.scene);flush();
    assert.equal(call(left,'IsValid'),0);
    assert.equal(call(right,'IsValid'),1);
    assert.throws(()=>scope(left),/handle is invalid/);
    const later=manager('LoadSceneAsync','Other',1);flush();
    assert.equal(scene(later.scene).domain,0);
    assert.equal(scene(later.scene,true).domain,0);
});

test('Single transitions hold a local world until the destination owns it and cancelled loads release references',()=>{
    const {s,manager,scene,call,flush}=setup();
    const type='PhysicsSceneLoadScope',start=h=>s.call(type,'.ctor',null,[h]);
    const creator=manager('CreateScene','Course',{localPhysicsMode:3});
    const local=scene(creator),oldPlane=scene(creator,true);
    const scope=start(local);
    const first=manager('LoadSceneAsync','Other',0);
    call(scope,'Dispose');
    flush();
    assert.equal(call(local,'IsValid'),1);
    assert.equal(call(oldPlane,'IsValid'),0);
    assert.equal(call(scene(first.scene),'Equals',local),1);
    const holder=start(local);
    const cancelled=manager('LoadSceneAsync','Main',1);
    assert.equal(s.scenes.abandon(cancelled),true);
    s.release(holder);
    const second=manager('LoadSceneAsync','Main',0);flush();
    assert.equal(call(local,'IsValid'),0);
    assert.equal(scene(second.scene).domain,0);
    assert.throws(()=>start(s.zero('PhysicsScene')),/handle is invalid/);
    const other=scene(manager('CreateScene','Replacement',{localPhysicsMode:2}));
    assert.equal(other.index,local.index);
    assert.notEqual(other.version,local.version);
});

test('An abbreviated scope can set the default again and an explicit new world remains independent',()=>{
    const {s,manager,scene,call,flush}=setup();
    const local=scene(manager('CreateScene','Library',{localPhysicsMode:2}));
    const ref=s.ref({},'holder');
    const type='PhysicsSceneLoadScope';
    s.call(type,'.ctor',ref,[local]);
    assert.equal(call(local,'Equals',call(s.get(ref),'get_scene')),1);
    assert.throws(()=>s.call(type,'.ctor',null,[scene(manager('GetActiveScene'))]),/previous scope/i);
    s.release(ref);
    const reset=s.call(type,'.ctor',null,[scene(manager('GetActiveScene'))]);
    const standard=manager('LoadSceneAsync','Other',1);
    call(reset,'Dispose');
    s.call(type,'.ctor',ref,[local]);
    const unique=manager('LoadSceneAsync','Other',{localPhysicsMode:2,loadSceneMode:1});
    s.release(ref);
    flush();flush();
    assert.equal(scene(standard.scene).domain,0);
    assert.notEqual(scene(unique.scene).domain,0);
    assert.equal(call(local,'Equals',scene(unique.scene)),0);
});

test('Scene box defaults exclude Ignore Raycast without changing static overlap defaults',()=>{
    const {v,q}=polyMath(),{s,manager,scene,call}=setup();
    const world=scene(manager('GetActiveScene'));
    s.call('GameObject','set_layer',s.component(s.map[1],'GameObject'),[2]);
    const args=[v(),v(2,2,2),[null]];
    assert.equal(call(world,'OverlapBox',...args),0);
    assert.equal(call(world,'OverlapBox',...args,q(),-1,0),1);
    assert.equal(s.call('Physics','OverlapBoxNonAlloc',null,args),1);
});

test('Shape casts into an existing buffer preserve the supplied direction and travel parameter',()=>{
    const {v,q}=polyMath(),{s,manager,scene,call}=setup();
    const world=scene(manager('GetActiveScene')),from=v(-4,0,0),dir=v(3,0,0);
    for(const [name,args,tail] of [
        ['SphereCast',[from,.5,dir],[]],
        ['CapsuleCast',[v(-4,-.5,0),v(-4,.5,0),.5,dir],[]],
        ['BoxCast',[from,v(.5,.5,.5),dir],[q()]]
    ]){
        const hits=[null];
        assert.equal(s.call('Physics',name+'All',null,[...args,...tail,2,-1,0]).length,0);
        const all=s.call('Physics',name+'All',null,[...args,...tail,4,-1,0]);
        assert.ok(Math.abs(all[0].distance-3)<1e-5);
        assert.equal(s.call('Physics',name+'NonAlloc',null,[...args,hits,...tail,2,-1,0]),1);
        assert.ok(Math.abs(hits[0].distance-1)<1e-5);
        hits[0]=null;
        assert.equal(call(world,name,...args,hits,...tail,2,-1,0),1);
        assert.ok(Math.abs(hits[0].point.x+.5)<1e-5);
    }
});
