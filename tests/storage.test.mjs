import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyScene} from '../tools/runtime.mjs';

const path='../Validation/Fixtures/storage',save='/persistent/profiles/one.save';
const json='PolySpecs.Checks.StorageProbe+Progress';
const invoke=(s,n,...args)=>s.call('System.IO.File',n,null,args);
test('Unity constructors, private fields, lists, overwrites and file-backed inventory agree with the editor',()=>{
    const app=play(path),probe=app.script('StorageProbe');
    const expected=JSON.parse(readFileSync(new URL(path+'/reference.json',import.meta.url)));
    app.tick();
    for(const [k,v] of Object.entries(expected)){
        if(typeof v==='string')assert.deepEqual(JSON.parse(probe[k]),JSON.parse(v),k);
        else assert.equal(probe[k],+v,k);
    }
    assert.equal(app.storage.size,0);
});
test('Virtual files survive scene replacement, reject traversal and cannot alias PlayerPrefs',()=>{
    const store=new Map(),s=play(path,store).state;
    invoke(s,'WriteAllText',save,'hello');
    invoke(s,'AppendAllText',save,' world');
    s.call('PlayerPrefs','SetString',null,[save,'test']);
    const reloaded=play(path,store).state;
    assert.equal(invoke(reloaded,'ReadAllText',save),'hello world');
    assert.equal(reloaded.call('PlayerPrefs','GetString',null,[save]),'test');
    invoke(s,'Copy',save,save+'2');
    assert.throws(()=>invoke(s,'Copy',save,save+'2'),/exists/);
    invoke(s,'Move',save+'2',save+'3');
    assert.equal(invoke(reloaded,'Exists',save+'2'),0);
    assert.equal(invoke(reloaded,'ReadAllText',save+'3'),'hello world');
    for(const bad of ['/persistent/../name','../../save','/persistent-x/item','/x','/persistent/','/persistent/./','/persistent/c:\\save','/persistent/file\0']){
        assert.equal(invoke(s,'Exists',bad),0);
        assert.throws(()=>invoke(s,'WriteAllText',bad,'a'),/persistentDataPath|Invalid/);
    }
});
test('Store quota failure restores the previous save and previous handler',()=>{
    const store=new Map(),old=()=>assert.fail('unexpected previous callback');
    const adapter={onStoreFull:old,getSizeInBytes:()=>0,getMaxSizeInBytes:()=>8,
        putString(k,v){store.set(k,v);if(v.length>8)this.onStoreFull()},
        getString:k=>store.get(k),has:k=>store.has(k),remove:k=>store.delete(k)};
    const s=play(path,store,{store:adapter}).state;
    invoke(s,'WriteAllText',save,'good');
    assert.throws(()=>invoke(s,'WriteAllText',save,'longer than the quota'),/quota/);
    assert.equal(invoke(s,'ReadAllText',save),'good');
    assert.equal(adapter.onStoreFull,old);
});
test('A JSON string cannot choose its own type, metadata, constructor or unknown fields',()=>{
    const app=play(path),s=app.state;
    app.tick();
    const read=str=>s.call('JsonUtility','FromJson',null,[str],json);
    const object=read('{"$type":"test","$node":99,"day":3,"__proto__":{"owned":1},"constructor":"oops","temporary":123}');
    assert.equal(object.$type,json);assert.equal(object.day,3);
    for(const field of ['$node','owned','constructor','temporary'])assert.equal(object[field],undefined);
    assert.throws(()=>read('['),/Invalid JSON/);
    assert.throws(()=>read('[]'),/Expected a JSON object/);
    assert.throws(()=>read('{"levels":1}'),/array/);
    assert.equal(read(''),null);
});

test('JsonUtility overwrites boxed scalar fields and preserves shared array storage until resize',()=>{
    const s=polyScene({v:1,nodes:[],valueContracts:true,storage:{
        State:{value:true,fields:[['pilot','Pilot'],['level','Int32']]},
        Pilot:{value:true,fields:[['position','Vector3'],['items','[Int32']]}
    }},[]);
    const input={$struct:true,$type:'State',pilot:{$struct:true,$type:'Pilot',
        position:{x:10,y:-3,z:4},items:[6,2]},level:7};
    const boxed=s.boxes.wrap('State',input);
    const write=()=>JSON.parse(s.call('JsonUtility','ToJson',null,[boxed]));
    assert.deepEqual(write(),{pilot:{position:{x:10,y:-3,z:4},items:[6,2]},level:7});
    const identity=boxed.value;
    s.call('JsonUtility','FromJsonOverwrite',null,['{"pilot":{"items":[3,8]},"level":9}',boxed]);
    assert.equal(boxed.value,identity);
    assert.deepEqual(write(),{pilot:{position:{x:10,y:-3,z:4},items:[3,8]},level:9});
    assert.equal(input.level,7);
    assert.equal(boxed.value.pilot.items,input.pilot.items);
    assert.deepEqual(input.pilot.items,[3,8]);
    s.call('JsonUtility','FromJsonOverwrite',null,['{"pilot":{"items":[2,3,5]}}',boxed]);
    assert.notEqual(boxed.value.pilot.items,input.pilot.items);
    assert.deepEqual(input.pilot.items,[3,8]);
    assert.deepEqual(write(),{pilot:{position:{x:10,y:-3,z:4},items:[2,3,5]},level:9});
});

test('Unity 6000.2 keeps the list identity through both JSON overwrite sizes',()=>{
    const s=polyScene({v:1,nodes:[],valueContracts:true,storage:{
        Progress:{value:true,fields:[['items','[Int32'],['backpack','+Int32']]}
    }},[]);
    for(const data of [[3,8],[3,8,2]]){
        const input={$struct:true,$type:'Progress',items:[6,2],backpack:[6,2]};
        const boxed=s.boxes.wrap('Progress',input);
        s.call('JsonUtility','FromJsonOverwrite',null,[JSON.stringify({items:data,backpack:data}),boxed]);
        assert.equal(boxed.value.items===input.items,data.length===2);
        assert.equal(boxed.value.backpack,input.backpack);
        assert.deepEqual(input.backpack,data);
        assert.deepEqual(input.items,data.length===2?data:[6,2]);
    }
});
