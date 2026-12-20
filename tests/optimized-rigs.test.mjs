import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function optimized(prefab=false,edit=()=>{}){
    const joint=(parent,name,p)=>[parent,name,p,[0,0,0,1],[1,1,1]];
    const skeleton={joints:[
        joint(1,'Arm',[1,0,0]),joint(2,'Hand',[0,2,0]),joint(1,'Other',[0,1,0]),
        joint(4,'Hand',[0,0,1])],sockets:[[3,3]]};
    const tracks=[
        {path:'Arm',key:'p.x',values:[1,3]},
        {path:'Arm/Hand',key:'p.z',values:[0,4]},
        {path:'Other/Hand',key:'p.y',values:[0,-2]}
    ];
    const states=[{name:'Reach',full:'Base.Reach',speed:1,motion:0,write:true,transitions:[]}];
    const animator={skeleton,optimized:true,clips:[{name:'Reach',time:1,tracks,events:[]}],
        parameters:[],layers:[{name:'Base',states,initial:0,weight:1,any:[]}]};
    const nodes=[{id:1,name:'Model',animator,p:[10,0,0],prefab},
        {id:2,name:'Skin',parent:1,kind:'SkinnedMeshRenderer',prefab,skin:{bones:[3,5,2],root:0,joint:2,skeleton:1}},
        {id:3,name:'Hand',parent:1,p:[1,2,0],prefab},
        {id:4,name:'Tool',parent:3,p:[0,0,1],prefab}];
    edit(nodes);
    return polyScene({v:1,mathVersion:67,animation:true,skeletons:true,nodes},[]);
}
const point=p=>[p.x,p.y,p.z];
const pose=(s,n,dt)=>s.call('Animator','Update',n.animator,[dt]);
test('Optimized animation drives private bones and an exposed socket without publishing hidden GameObjects',()=>{
    const s=optimized(),actor=s.map[1],mesh=s.map[2],socket=s.map[3];
    const render=s.component(mesh,'SkinnedMeshRenderer');
    assert.equal(s.nodes.length,4);
    assert.equal(s.call('Transform','get_childCount',s.component(actor,'Transform'),[]),2);
    assert.equal(s.find('Arm',actor),null);
    assert.equal(s.find('Hand',actor),socket);
    assert.equal(s.call('Animator','get_hasTransformHierarchy',actor.animator,[]),0);
    assert.equal(s.call('SkinnedMeshRenderer','get_bones',render,[]).length,0);
    assert.equal(s.call('SkinnedMeshRenderer','get_rootBone',render,[]),null);
    pose(s,actor,.5);
    const [a,b,root]=mesh.skin.bones.map(id=>s.map[id]);
    assert.equal(mesh.skin.root,root.id);
    assert.deepEqual(point(s.world(a).p),[12,2,2]);
    assert.deepEqual(point(s.world(b).p),[10,0,1]);
    assert.deepEqual(point(socket.p),[2,2,2]);
    assert.deepEqual(point(s.world(s.map[4]).p),[12,2,3]);
    assert.ok(s.visible.has(a)&&s.visible.has(b));
    s.enable(actor,false);
    assert.ok(!s.visible.has(a)&&!s.visible.has(b));
    s.enable(actor,true);
    assert.ok(s.visible.has(a));
});
test('Prefab instances own independent private poses, remapped skins, sockets and teardown',()=>{
    const s=optimized(true);
    const spawn=()=>s.call('Object','Instantiate',null,[s.component(s.map[1],'GameObject')]).$node;
    const a=spawn(),b=spawn();
    pose(s,a,.125);pose(s,b,.75);
    const ids=s.find('Skin',a).skin.bones;
    assert.ok(ids.every(id=>!s.find('Skin',b).skin.bones.includes(id)));
    assert.deepEqual(point(s.find('Hand',a).p),[1.25,2,.5]);
    assert.deepEqual(point(s.find('Hand',b).p),[2.5,2,3]);
    assert.deepEqual(point(s.map[3].p),[1,2,0]);
    const joints=a.poseRig.joints.slice(2);
    s.call('Object','Destroy',null,[a.components.GameObject]);
    s.tick(.02);
    assert.ok(joints.every(j=>j.dead&&!s.visible.has(j)&&!s.map[j.id]));
    assert.ok(b.poseRig.joints.slice(2).every(j=>s.visible.has(j)));
});
test('Incomplete private skeleton records are rejected instead of silently binding another instance',()=>{
    assert.throws(()=>optimized(false,n=>n[0].animator.skeleton.joints[1][0]=9),/Invalid skeleton parent/);
    assert.throws(()=>optimized(false,n=>n[1].skin.bones[2]=9),/Invalid skin binding/);
});
test('an instance cloned from another clone binds its own joints and exposed renderer',()=>{
    const s=optimized(true,nodes=>{
        nodes[0].animator.skeleton.sockets.push([4,2]);
    });
    const spawn=node=>s.call('Object','Instantiate',null,[s.component(node,'GameObject')]).$node;
    const first=spawn(s.map[1]),second=spawn(first),third=spawn(second);
    pose(s,first,.25);pose(s,second,.5);pose(s,third,.75);
    for(const [i,actor] of [first,second,third].entries()){
        const renderer=s.find('Skin',actor),arm=actor.poseRig.paths.Arm;
        assert.equal(renderer.skin.root,arm.id);
        assert.deepEqual(point(renderer.p),point(arm.p));
        assert.equal(s.find('Hand',actor).p.z,i+1);
        assert.ok(renderer.skin.bones.every(id=>actor.poseRig.joints.includes(s.map[id])));
    }
    s.call('Object','Destroy',null,[second.components.GameObject]);
    s.tick(.03);
    pose(s,third,.05);
    assert.ok(s.find('Skin',third).skin.bones.every(id=>s.visible.has(s.map[id])));
});
