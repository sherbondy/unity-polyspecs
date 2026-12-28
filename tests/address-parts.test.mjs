import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const api='AddressableAssets.Addressables',ref='AddressableAssets.AssetReference';
const typed=ref+'T`1',evaluator='AddressableAssets.IKeyEvaluator',atlas='U2D.SpriteAtlas';
const guid='c3d67b1f42f64cdebfa82df52efaf299';
const second='561632ac57744345b0974f90e3b4136c';

function shelf(){
    const sprites=['Peak','Pine','Fog','Peak'].map(name=>({name}));
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],nodes:[{id:1,name:'Shelf'}],
        guids:true,collections:true,spriteAPI:true,sprites,
        spriteAtlases:[{name:'Weather',tag:'cloud',sprites:[2,0,3],variant:true}],
        addresses:[
            {keys:['trail',guid,'tiles'],primary:'trail',dependencies:[0,1],types:['Texture2D','Texture','Object'],
                asset:{$texture:'tiles'},parts:sprites.slice(0,2).map(({name},index)=>
                    ({name,types:['Sprite','Object'],asset:{$sprite:index}}))},
            {keys:['skies',second,'tiles'],primary:'skies',dependencies:[1,2],types:[atlas,'Object'],asset:{$spriteAtlas:0}}
        ]},[]);
    const call=(value,name,...args)=>s.call(value.$type,name,value,args);
    const load=(key,type='Sprite')=>s.call(api,'LoadAssetAsync',null,[key],type);
    const run=(h)=>call(h,'WaitForCompletion');
    const release=(...args)=>args.forEach(h=>s.call(api,'Release',null,[h]));
    const empty=()=>assert.equal(s.addresses.count(),0);
    return {s,call,load,run,release,empty};
}

test('AssetReference uses its selected subobject for every new lease, with the old handle still owning the previous result',()=>{
    const {s,call,run,empty}=shelf();
    const r=s.decode({$address:guid,kind:ref+'Sprite',assetType:'Sprite',part:'Pine'});
    const via=(name,...args)=>s.call(ref,name,r,args);
    assert.equal(via('get_RuntimeKey'),guid+'[Pine]');
    assert.equal(via('get_SubObjectName'),'Pine');
    assert.equal(via('get_AssetGUID'),guid);
    assert.ok(via('RuntimeKeyIsValid'));
    assert.equal(s.call(evaluator,'get_RuntimeKey',r,[]),guid+'[Pine]');
    assert.ok(s.matches(r,typed)&&s.matches(r,evaluator)&&s.matches(r,ref));
    const open=()=>s.call(typed,'LoadAssetAsync',r,[],'Sprite');
    const h=open();
    via('set_SubObjectName','Peak');
    assert.ok(!call(open(),'IsValid'));
    const a=run(h);
    assert.equal(a.name,'Pine');
    assert.equal(via('get_Asset'),a);
    via('ReleaseAsset');
    assert.equal(run(open()).name,'Peak');
    via('ReleaseAsset');
    via('set_SubObjectName',null);
    assert.equal(via('get_RuntimeKey'),guid);
    assert.equal(via('ToString'),'['+guid+']');
    empty();
});

test('Typed references constructed at runtime use player validation and GUID parsing',()=>{
    const {s,call,load,run,release,empty}=shelf();
    const obj=s.call(typed,'.ctor',null,[guid],'Sprite');
    assert.ok(s.call(ref,'RuntimeKeyIsValid',obj,[]));
    const formatted=s.call(ref,'.ctor',null,['{c3d67b1f-42f6-4cde-bfa8-2df52efaf299}']);
    assert.ok(call(formatted,'RuntimeKeyIsValid'));
    const named=s.call(ref,'.ctor',null,['trail']);
    assert.equal(call(named,'RuntimeKeyIsValid'),0);
    call(named,'set_SubObjectName','Pine');
    const h=load(named),a=run(h);
    assert.equal(a.name,'Pine');
    assert.equal(s.call(typed,'ValidateAsset',obj,[a],'Sprite','Object'),1);
    assert.equal(s.call(typed,'ValidateAsset',obj,[a],'GameObject','Object'),1);
    assert.equal(s.call(typed,'ValidateAsset',obj,['Assets/p.png'],'Sprite','System.String'),0);
    assert.equal(s.call(typed,'ValidateAsset',obj,[s.decode({$spriteAtlas:0})],'Sprite','Object'),0);
    assert.equal(call(named,'ValidateAsset',null),1);
    release(h);empty();
});

test('Sliced texture, named keys, arrays and IList requests retain their own identities',()=>{
    const {s,call,load,run,release,empty}=shelf();
    const a=load('trail'),b=load(guid+'[Peak]'),c=load('tiles[Pine]'),d=load('trail','Sprite[]'),
        e=load(guid,'System.Collections.Generic.IList`1<Sprite>'),f=load('trail','Texture2D');
    const top=run(a),one=run(b),pine=run(c),array=run(d),list=run(e),texture=run(f);
    assert.equal(top,one);
    assert.equal(pine.name,'Pine');
    assert.equal(texture.$type,'Texture2D');
    assert.deepEqual(Array.from(array,x=>x.name),['Peak','Pine']);
    assert.deepEqual(Array.from(list,x=>x.name),['Peak','Pine']);
    assert.equal(list[1],pine);
    assert.notEqual(array,list);
    array[0]=null;
    assert.equal(list[0],one);
    const init=s.call(api,'InitializeAsync',null,[false]);
    const locator=run(init);
    assert.equal(call(locator,'get_AllLocations').length,2);
    assert.ok(!Array.from(call(locator,'get_Keys')).some(k=>k.includes('[')));
    release(init,a,b,c,d,e,f);empty();
});

test('Atlas typed locations share clones until the final release and expose the parent dependency',()=>{
    const {s,call,load,run,release,empty}=shelf();
    const q=s.call(api,'LoadResourceLocationsAsync',null,['skies[Fog]','Sprite']);
    const locations=run(q);
    assert.equal(locations.length,1);
    const where=locations[0];
    assert.equal(call(where,'get_PrimaryKey'),'skies[Fog]');
    assert.equal(call(where,'get_ResourceType'),'Sprite');
    assert.ok(call(where,'get_HasDependencies'));
    const dep=call(where,'get_Dependencies')[0];
    assert.equal(call(dep,'get_ResourceType'),atlas);
    const h=load(where),k=load(second+'[Fog]'),a=run(h);
    assert.equal(a,run(k));
    assert.equal(a.name,'Fog');
    release(h,q);assert.ok(!a.$dead);
    release(k);assert.ok(a.$dead);empty();
    const fresh=load('skies[Fog]');
    assert.notEqual(run(fresh),a);
    release(fresh);empty();
});

test('Direct atlas access preserves member order, handles duplicate names and never changes the source',()=>{
    const {s,call,load,run,release,empty}=shelf();
    const h=load('skies',atlas),sheet=run(h);
    assert.equal(sheet,s.decode({$spriteAtlas:0}));
    assert.equal(call(sheet,'get_spriteCount'),3);
    assert.equal(call(sheet,'get_tag'),'cloud');
    assert.ok(call(sheet,'get_isVariant'));
    const a=call(sheet,'GetSprite','Peak'),b=call(sheet,'GetSprite','Peak');
    assert.notEqual(a,b);
    assert.equal(a.sourceIndex,0);
    assert.equal(a.name,'Peak');
    const independent=s.call('Object','Instantiate',null,[a],'Sprite');
    assert.equal(independent.name,'Peak(Clone)');
    s.spriteAssets.dispose(independent);
    assert.ok(call(sheet,'CanBindTo',a));
    assert.ok(call(sheet,'CanBindTo',s.visual.sprites[0]));
    assert.equal(call(sheet,'CanBindTo',s.visual.sprites[1]),0);
    assert.equal(call(sheet,'GetSprite','absent'),null);
    const two=[null,null],more=[null,null,a];
    assert.equal(call(sheet,'GetSprites',two),2);
    assert.deepEqual(two.map(x=>x.sourceIndex),[2,0]);
    assert.deepEqual(two.map(x=>x.name),['Fog','Peak']);
    assert.equal(call(sheet,'GetSprites',more,'Peak'),2);
    assert.deepEqual(more.map(x=>x.sourceIndex),[0,3,0]);
    assert.equal(more[2],a);
    for(const x of new Set([a,b,...two,...more]))s.spriteAssets.dispose(x);
    assert.ok(!s.visual.sprites[0].$dead);
    release(h);empty();
});

test('Unavailable subassets and mismatched types fail without falling back to the main texture or leaking pins',()=>{
    const {call,load,run,release,empty}=shelf();
    for(const [key,type]of [['trail[Fog]','Sprite'],['trail[Pine]','Texture2D'],['skies','Sprite'],
        ['skies[Peak]','Mesh'],['trail[__proto__]','Sprite'],['skies','Mesh[]']]){
        const h=load(key,type);
        assert.equal(run(h),null);
        assert.equal(call(h,'get_Status'),2);
        release(h);empty();
    }
});

test('Collections stay on the operation handle and never masquerade as Unity objects',()=>{
    for(const kind of ['Sprite[]','System.Collections.Generic.IList`1<Sprite>']){
        const {s,call,run,empty}=shelf();
        const r=s.decode({$address:guid,kind:ref,assetType:'Object'});
        for(let i=0;i<2;i++){
            const h=s.call(ref,'LoadAssetAsync',r,[],kind);
            const result=run(h);
            assert.deepEqual(Array.from(result,x=>x.name),['Peak','Pine']);
            assert.equal(call(r,'get_Asset'),null);
            assert.equal(call(call(r,'get_OperationHandle'),'get_Result'),result);
            call(r,'ReleaseAsset');
            empty();
        }
    }
});

test('A resident prefab instantiates immediately, owns an independent lease and defers new completion handlers',()=>{
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],
        nodes:[{id:1,name:'Deck'},{id:2,name:'Crate',prefab:true}],
        addresses:[{keys:['cargo',guid],primary:'cargo',dependencies:[0],types:['Object','GameObject'],asset:{$id:2,kind:'GameObject'}}]},[]);
    const frame=()=>s.tick(1/60);
    const call=(name,...args)=>s.call(api,name,null,args,'GameObject');
    const spawn=()=>call('InstantiateAsync',guid,s.component(s.map[1],'Transform'),false,true);
    const read=(h,name,...args)=>s.call(h.$type,name,h,args);
    const load=call('LoadAssetAsync','cargo');
    const cold=spawn();
    assert.equal(read(cold,'get_IsDone'),0);
    frame();
    assert.equal(read(cold,'get_IsDone'),1);
    assert.equal(call('ReleaseInstance',cold),1);
    const warm=spawn();
    assert.equal(read(warm,'get_IsDone'),1);
    const instance=read(warm,'get_Result');
    assert.equal(instance.$node.parent,1);
    assert.notEqual(instance,read(load,'get_Result'));
    call('Release',load);
    const events=[];
    let nested;
    read(warm,'add_Completed',{$nativeDelegate:h=>{
        events.push(read(h,'get_Result'));
        nested=spawn();
        read(nested,'add_Completed',{$nativeDelegate:v=>events.push(read(v,'get_Result'))});
        call('ReleaseInstance',instance);
    }});
    assert.deepEqual(events,[]);
    frame();
    assert.deepEqual(events,[instance]);
    assert.equal(read(nested,'get_IsDone'),1);
    const other=read(nested,'get_Result');
    assert.notEqual(other,instance);
    frame();
    assert.deepEqual(events,[instance,other]);
    assert.equal(call('ReleaseInstance',other),1);
    frame();
    assert.equal(s.addresses.count(),0);
    const fresh=spawn();
    assert.equal(read(fresh,'get_IsDone'),0);
    frame();
    assert.equal(call('ReleaseInstance',fresh),1);
    frame();
    assert.equal(s.addresses.count(),0);
});
