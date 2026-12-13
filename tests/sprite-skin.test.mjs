import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,decode} from '../tools/runtime.mjs';

const type='U2D.Animation.SpriteSkin';
function actor(){
    const frames=['idle','swap','flat','mismatch','tip'].map((name,i)=>({
        name,mesh:'m'+i,texture:'t'+i,joints:[2,2,0,3,1][i],
        boneNames:[['Root','Leaf'],['Leaf','Root'],[],['Root','Leaf','Unknown'],['Leaf']][i],
        originJoint:i===1,center:[0,0,0],size:[1,1,0]
    }));
    const notices=[];
    const s=polyScene({v:1,sprites:frames,nodes:[
        {id:1,kind:'SpriteRenderer',parts:[{color:[1,1,1,1]}],sprite:0,
            spriteRig:{bones:[2,3],root:2,names:['Root','Leaf'],auto:true}},
        {id:2,parent:1,name:'Root'},{id:3,parent:2,name:'Leaf'}
    ]},[],{log:x=>notices.push(x)});
    return {s,n:s.map[1],notices};
}

test('SpriteSkin rebinds named frames and does not keep a stale skin on a static, empty or mismatched frame',()=>{
    const {s,n,notices}=actor();
    const driver=s.component(n,type);
    const ids=()=>Array.from(n.skin.bones);
    assert.deepEqual(ids(),[2,3]);
    assert.equal(s.call(type,'get_rootBone',driver,[]).$node.id,2);
    s.call('SpriteRenderer','set_sprite',s.component(n,'SpriteRenderer'),[s.visual.sprites[1]]);
    assert.deepEqual(ids(),[3,2,1]);
    assert.equal(n.parts[0].texture,'t1');
    s.visual.sprite(n,2);assert.equal(n.skin,null);
    s.visual.sprite(n,-1);assert.equal(n.skin,null);
    s.visual.sprite(n,3);assert.equal(n.skin,null);
    s.visual.sprite(n,3);assert.equal(notices.length,1);
    s.visual.sprite(n,4);assert.deepEqual(ids(),[3]);
    s.visual.sprite(n,0,false);assert.equal(n.skin,null);
    s.call('Behaviour','set_enabled',driver,[true]);assert.deepEqual(ids(),[2,3]);
    s.call(type,'set_autoRebind',driver,[0]);
    s.visual.sprite(n,1);assert.deepEqual(ids(),[2,3,1]);
});

test('Cloning a disabled skinned sprite remaps all bone IDs before its first deformed frame',()=>{
    const {s,n}=actor();
    s.visual.sprite(n,1,false);
    n.flipX=true;
    const duplicate=s.duplicate(n,[]);
    assert.equal(duplicate.skin,null);
    assert.equal(duplicate.flipX,true);
    const c=s.component(duplicate,type);
    s.call('Behaviour','set_enabled',c,[true]);
    const bones=s.call(type,'get_boneTransforms',c,[]);
    assert.deepEqual(Array.from(duplicate.skin.bones),[bones[1].$node.id,bones[0].$node.id,duplicate.id]);
    assert.equal(bones[0].$node.parent,duplicate.id);
    assert.equal(bones[1].$node.parent,bones[0].$node.id);
    assert.equal(n.skin,null);
    assert.deepEqual(Array.from(n.spriteRig.bones),[2,3]);
});

test('All-zero source weights map to the local origin and invalid collapse indices are rejected',()=>{
    const raw=Buffer.alloc(40+14*3),weights=Buffer.alloc(36);
    raw.writeFloatLE(3.5);
    for(let i=0;i<3;i++)weights.writeUInt16LE(65535,i*12+1);
    const def={v:raw.toString('base64'),i:Buffer.from([0,0,1,0,2,0]).toString('base64'),
        skin:{weights:weights.toString('base64'),inverse:[[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]],collapsed:[1]}};
    const mesh=decode(def);
    assert.equal(mesh.vertices[0],3.5);
    assert.equal(mesh.vertices[8],0);
    assert.equal(mesh.vertices[16],3.5);
    def.skin.collapsed=[-1];
    assert.throws(()=>decode(def),/collapsed vertex/);
});

test('Additional joints resolve only inside this instance and ambiguous names leave the frame rigid',()=>{
    const {s,n}=actor();
    const extra=s.makeNode({name:'Unknown',parent:2});
    const other=s.makeNode({name:'Unknown'});
    s.visual.sprite(n,3);
    assert.deepEqual(Array.from(n.skin.bones),[2,3,extra.id]);
    const duplicate=s.duplicate(n,[]);
    const added=duplicate.skin.bones[2];
    assert.notEqual(added,extra.id);assert.notEqual(added,other.id);
    assert.equal(s.map[added].parent,duplicate.spriteRig.root);
    s.makeNode({name:'Unknown',parent:2});
    s.visual.sprite(n,3);assert.equal(n.skin,null);
    s.visual.sprite(duplicate,3);assert.equal(duplicate.skin.bones[2],added);
});
