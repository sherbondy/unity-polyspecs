import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const kind='U2D.Animation.SpriteLibrary',part='U2D.Animation.SpriteResolver';
function studio(){
    const assets=[0,1].map(i=>({type:kind+'Asset',name:'Look '+i,
        fields:{entries:[['Eyes','Open',2*i,101],['Eyes','Closed',2*i+1,102],['Badge','None',-1,103]]}}));
    const sprites=Array.from({length:4},(_,i)=>({name:'Frame '+i,mesh:'mesh'+i,texture:'atlas'+i}));
    const nodes=[{id:1,name:'First',library:{asset:{$asset:0},overrides:[]}},
        {id:2,name:'Second',library:{asset:{$asset:1},overrides:[]}},
        {id:3,name:'Actor',parent:1,kind:'SpriteRenderer',sprite:0,resolver:{category:'Eyes',label:'Open',hash:101},
            parts:[{mesh:'mesh0',texture:'atlas0',color:[1,1,1,1]}]}];
    const s=polyScene({v:1,assets,sprites,nodes,libraries:true},[]);
    const act=(obj,fn,...args)=>s.call(obj.$type,fn,obj,args);
    return {s,n:s.map[3],a:s.map[1].library,b:s.map[2].library,act};
}
test('Sprite library swaps and overrides respect category, label, parent and serialized null artwork',()=>{
    const {s,n,a,b,act}=studio(),c=n.resolver;
    assert.equal(c.$type,part);assert.equal(act(c,'get_spriteLibrary'),a);
    assert.equal(act(c,'SetCategoryAndLabel','Eyes','Closed'),1);
    assert.equal(n.sprite.index,1);assert.equal(n.parts[0].texture,'atlas1');
    act(a,'AddOverride',s.assets[1],'Eyes','Closed');
    assert.equal(act(a,'HasOverride','Eyes','Closed'),1);assert.equal(n.sprite.index,3);
    act(a,'RemoveOverride','Eyes');assert.equal(n.sprite.index,1);
    act(a,'set_spriteLibraryAsset',s.assets[1]);assert.equal(n.sprite.index,3);
    act(b,'AddOverride',s.visual.sprites[0],'Eyes','Closed');
    s.detach(n,s.map[2],false);assert.equal(n.sprite.index,0);
    assert.equal(act(c,'SetCategoryAndLabel','Missing','Entry'),0);assert.equal(n.sprite.index,0);
    assert.equal(act(c,'SetCategoryAndLabel','Badge','None'),1);assert.equal(n.sprite,null);
    s.libraries.resolve(n,101);assert.equal(n.sprite.index,2);
});
test('Changing a cloned SpriteLibrary leaves the source overrides and selector untouched',()=>{
    const {s,n,a,act}=studio();
    act(a,'AddOverride',s.visual.sprites[3],'Eyes','Open');
    const other=s.duplicate(s.map[1],[]),actor=s.childNodes(other)[0];
    act(other.library,'RemoveOverride','Eyes');
    assert.equal(n.sprite.index,3);assert.equal(actor.sprite.index,0);
    act(actor.resolver,'SetCategoryAndLabel','Eyes','Closed');assert.equal(actor.sprite.index,1);
    assert.equal(act(n.resolver,'GetLabel'),'Open');
});
