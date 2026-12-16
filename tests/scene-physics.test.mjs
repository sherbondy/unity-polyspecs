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
