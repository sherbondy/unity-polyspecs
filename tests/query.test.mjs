import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function fixture(){
    const script=()=>({type:'Lookup.Scanner',fields:{}});
    const types={'Lookup.Scanner':{},$factory:{'Lookup.Scanner':{kind:'script'}},
        $bases:{'Lookup.Scanner':['Component','Behaviour','MonoBehaviour','Lookup.CommonBase','Lookup.IScan']},
        $contracts:{Component:['Camera','Transform'],Behaviour:['Camera']},
        $queries:{Component:true,Behaviour:true},$componentNames:{
            Transform:['Transform','Component'],Camera:['Camera','Behaviour','Component'],
            'Lookup.Scanner':['Scanner','Lookup.Scanner','MonoBehaviour','Behaviour','Component']}};
    const nodes=[
        {id:3,name:'Base',tag:'Player',camera:true,scripts:[script(),script()],
            componentOrder:['Transform','Lookup.Scanner','Camera','Lookup.Scanner']},
        {id:5,name:'Leaf',parent:3,tag:'Player',scripts:[script()]},
        {id:7,name:'Hidden',parent:3,active:false,tag:'Player',scripts:[script()]},
        {id:9,name:'Template',prefab:true,tag:'Player',scripts:[script()]}
    ];
    const s=polyScene({v:1,tags:['Untagged','Player','Finish'],nodes,types,orderedEntities:true},[]);
    const obj=(key,x,...args)=>s.call('Object',key,x,args);
    const set=(x,v)=>obj('set_hideFlags',x,v),get=x=>obj('get_hideFlags',x);
    const find=(kind,include=0)=>s.call('Object','FindObjectsByType',null,[include,1],kind);
    const go=s.map[3].components.GameObject, camera=s.map[3].components.Camera;
    const tagged=(...args)=>s.call('GameObject','FindGameObjectsWithTag',null,args);
    return {s,go,camera,find,set,get,tagged,first:s.map[3].scripts[0],last:s.map[3].scripts[1],leaf:s.map[5].scripts[0]};
}

test('Tag result lists invalidate active enumerators, including an empty replacement',()=>{
    const {tagged,go}=fixture();
    const hits=[];
    tagged('Player',hits);
    assert.deepEqual(Array.from(hits,x=>x.$node.id),[3,5]);
    const v=hits.$version;
    tagged('Player',hits);
    assert.ok(hits.$version>v);
    assert.equal(hits[0],go);
    const before=hits.$version;
    tagged('Finish',hits);
    assert.equal(hits.length,0);
    assert.ok(hits.$version>before);
    assert.throws(()=>tagged('Player',null),e=>e.$type==='System.ArgumentNullException');
});

test('Component visibility in global searches is independent of local lookup and tags',()=>{
    const {s,go,find,set,get,tagged,first,last,leaf}=fixture();
    const scan='Lookup.Scanner';
    for(const flags of [1,2,4,8,16,32,52,61,0]){
        set(first,flags);
        const live=find(scan);
        assert.equal(live.includes(first),!(flags&4),String(flags));
        assert.equal(find(scan,1).includes(first),!(flags&4));
        assert.ok(live.includes(last)&&live.includes(leaf));
        assert.equal(live.length,flags&4?2:3);
        assert.equal(get(go),0);
        assert.equal(s.call('GameObject','GetComponent',go,[],scan),first);
        assert.equal(tagged('Player')[0],go);
    }
});

test('Assigning GameObject flags resets attached overrides without filtering child objects',()=>{
    const {s,go,camera,leaf,first,last,set,get,find}=fixture();
    set(go,4);
    for(const c of [first,last,camera,s.map[3].components.Transform])assert.equal(get(c),4);
    assert.equal(get(leaf),0);
    assert.deepEqual(Array.from(find('Lookup.Scanner'),x=>x.$node.id),[5]);
    assert.deepEqual(Array.from(find('GameObject'),x=>x.$node.id),[5]);
    assert.equal(s.call('GameObject','Find',null,['/Base']),go);
    assert.equal(s.call('GameObject','Find',null,['/Base/Leaf']),leaf.$node.components.GameObject);
    const added=s.call('GameObject','AddComponent',go,[],'Lookup.Scanner');
    assert.equal(get(added),4);
    set(first,0);
    assert.equal(get(first),0);
    assert.ok(find('Lookup.Scanner').includes(first));
    assert.equal(get(last),4);
    set(go,4);
    assert.equal(get(first),4);
    set(go,0);
    assert.equal(get(last),0);
    assert.equal(get(added),0);
    assert.equal(find('Lookup.Scanner').length,4);
});

test('Component string lookup uses camera and script names without treating managed contracts as names',()=>{
    const {s,go,camera,first}=fixture();
    for(const [kind,x] of [['GameObject',go],['Component',camera]]){
        const byName=key=>s.call(kind,'GetComponent',x,[key],'','System.String');
        const byType=key=>s.call(kind,'GetComponent',x,[key],'','System.Type');
        for(const key of ['Scanner','Lookup.Scanner','MonoBehaviour','Behaviour'])assert.equal(byName(key),first,key);
        assert.equal(byName('Camera'),camera);
        assert.equal(byName('Component'),s.map[3].components.Transform);
        for(const key of [null,'','Assembly-CSharp.Scanner','scanner','GameObject','Object','UnityEngine.Camera',
            'Camera ','IScan','Lookup.IScan','Lookup.CommonBase','toString','constructor','__proto__'])assert.equal(byName(key),null,String(key));
        assert.equal(byType('Lookup.IScan'),first);
        assert.equal(byType('Lookup.CommonBase'),first);
        assert.throws(()=>byType(null),e=>e.$type==='System.ArgumentException');
    }
});

test('GameObject list overload clears before tag resolution and validates the destination first',()=>{
    const {go,tagged}=fixture();
    const list=[go];
    assert.throws(()=>tagged('unregistered',list),e=>e.$type==='UnityException');
    assert.equal(list.length,0);
    assert.ok(list.$version>0);
    assert.throws(()=>tagged('unregistered',null),e=>e.$type==='System.ArgumentNullException');
});

test('Rooted queries stay in active scene roots and can follow a later sibling with the same name',()=>{
    const s=polyScene({v:1,nodes:[
        {id:1,name:'Dock'}, {id:2,parent:1,name:'Bin'}, {id:3,parent:2,name:'Slot'},
        {id:4,parent:1,name:'Bin'}, {id:5,parent:4,name:'Latch'},
        {id:6,parent:1,name:'Closed',active:false}, {id:7,parent:6,name:'Pocket'},
        {id:8,parent:3,name:'Hook'}, {id:9,parent:8,name:'Base2'},
        {id:10,parent:9,name:'Below'}, {id:11,name:'Base2'}, {id:12,parent:11,name:'Above'}
    ]},[]);
    const id=x=>x?.$node.id??null;
    const g=key=>id(s.call('GameObject','Find',null,[key]));
    const t=(n,key)=>id(s.call('Transform','Find',s.map[n].components.Transform,[key]));
    for(const key of [null,'','/','//Bin','Dock//Bin','/Bin','/Slot/Hook','/Base2/Below',
        'Dock/Closed','/Dock/Closed/Pocket','Closed/Pocket','Bin//Slot'])assert.equal(g(key),null,String(key));
    for(const [path,target] of [['Bin',2],['Bin/',2],['Bin/Latch',5],['Dock/Bin/Latch',5],
        ['/Dock/Bin/Slot/Hook',8],['Base2',9],['Base2/Below',10],['Base2/Above',12],['/Base2',11],
        ['/Base2/Above',12],['Slot/Hook',8],['Bin/Slot/',3]])assert.equal(g(path),target,path);
    for(const [path,target] of [['Bin',2],['Bin/',2],['Bin//Slot',null],['Bin/Latch',5],
        ['Bin/Slot/',3],['Closed/Pocket',7],['/Dock/Closed/Pocket',null],['/Dock',1],['/Base2',11],
        ['Dock/Bin',null],['',1],['/',null],['.',null]])assert.equal(t(1,path),target,path);
    assert.equal(t(2,'..'),1);
    assert.throws(()=>t(1,null),e=>e.$type==='System.ArgumentNullException');
    s.call('GameObject','SetActive',s.map[2].components.GameObject,[false]);
    assert.equal(t(1,'Bin'),2);
    assert.equal(t(2,'Slot'),3);
    assert.equal(g('Dock/Bin'),4);
    assert.equal(g('Dock/Bin/Slot'),null);
});

test('Instantiating a hierarchy retains local flag overrides by component occurrence',()=>{
    const {s,go,set,get,first,last}=fixture();
    set(go,4);
    set(first,0);set(last,2);
    const copy=s.call('Object','Instantiate',null,[go]);
    assert.equal(get(copy),4);
    assert.equal(get(copy.$node.components.Transform),4);
    assert.deepEqual(Array.from(copy.$node.scripts,get),[0,2]);
    set(copy,1);
    const next=s.call('Object','Instantiate',null,[copy]);
    assert.deepEqual(Array.from(next.$node.scripts,get),[1,1]);
    assert.equal(get(last),2);
});
