import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyMetadata} from '../tools/metadata-evidence.mjs';
import {polyScene} from '../tools/runtime.mjs';

test('Unity and Lens agree on CLR field order, integer widths, constructor selection and attribute execution',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/metadata.json'));
    assert.equal(verifyMetadata(proof),0);
    for(const k of [26,34,118,140,182,206,211,223]){
        const copy=structuredClone(proof);
        const bytes=Buffer.from(copy.comparison.simulator,'base64');
        bytes.writeFloatLE(bytes.readFloatLE(k*4)+1,k*4);
        copy.comparison.simulator=bytes.toString('base64');
        assert.throws(()=>verifyMetadata(copy),/measurement/);
    }
    const stale=structuredClone(proof);
    delete stale.comparison.sources['Runtime/MetadataTrial.cs'];
    assert.throws(()=>verifyMetadata(stale));
});

test('name lookups are restricted to player metadata and constructor errors retain their managed type',()=>{
    const r='System.Reflection.',s=polyScene({v:1,nodes:[],types:{
        $members:{Box:{type:'Box',fields:[{name:'Name',flags:20,attributes:6,shape:['System.String',0],
            slot:'Name',owner:'Box',token:12,fieldType:'System.String'}],ctors:[{params:[],id:0,public:true}]}},
        $typeFacts:{Box:{base:'System.Object'}},$reflection:{}
    },valueContracts:true},[S=>{throw S.exception('Thrown by constructor','System.InvalidOperationException')}],{});
    for(const key of ['toString','constructor','__proto__','prototype','id','$type']){
        assert.equal(s.call('System.Type','GetField','Box',[key]),null);
        assert.equal(s.call('System.Type','GetField',key,['Name']),null);
    }
    const field=s.call('System.Type','GetField','Box',['NAME',21]);
    const object={$type:'Box',Name:'Ok'};
    assert.equal(s.call(r+'FieldInfo','GetValue',field,[object]),'Ok');
    assert.throws(()=>s.call(r+'FieldInfo','GetValue',{...field,slot:'$type'},[object]),e=>e.$type===r+'TargetException');
    assert.throws(()=>s.call('System.Activator','CreateInstance',null,['Box']),e=>e.$type===r+'TargetInvocationException');
    assert.throws(()=>s.call('System.Activator','CreateInstance',null,['Absent']),e=>e.$type==='System.MissingMethodException');
});

test('Assembly enumeration returns a fresh read-only-list view of the compiled metadata',()=>{
    const s=polyScene({v:1,nodes:[],valueContracts:true,collections:true,types:{$reflection:{
        Point:{assembly:'Game',full:'Example.Point',methods:[],visible:true},
        Route:{assembly:'Game',full:'Example.Route',methods:[],visible:false},
        Visual:{assembly:'View',full:'Menu.Visual',methods:[],visible:true}
    }}},[],{});
    const loaded=()=>s.call('Assemblies.CurrentAssemblies','GetLoadedAssemblies',null,[]);
    const domain=s.call('System.AppDomain','get_CurrentDomain',null,[]);
    const list=loaded(),app=s.call('System.AppDomain','GetAssemblies',domain,[]);
    const type='System.Reflection.Assembly';
    assert.notEqual(list,app);
    assert.equal(list.length,2);
    const get=(a,name,...args)=>s.call(type,name,a,args);
    assert.equal(s.call('System.Collections.Generic.IReadOnlyCollection`1','get_Count',list,[]),2);
    assert.equal(s.call('System.Collections.Generic.IReadOnlyList`1','get_Item',list,[0]),app[0]);
    assert.deepEqual(Array.from(list,a=>get(a,'GetName').name),['Game','View']);
    assert.equal(get(list[0],'GetType','Example.Point'), 'Point');
    assert.equal(get(list[1],'GetType','Example.Point'),null);
    assert.equal(get(list[1],'GetType','Menu.Visual'),'Visual');
    assert.equal(get(list[0],'GetType','UnityEditor.EditorWindow'),null);
    assert.deepEqual(Array.from(get(list[0],'GetTypes')),['Point','Route']);
    assert.deepEqual(Array.from(get(list[0],'GetExportedTypes')),['Point']);
    list.length=0;
    assert.equal(loaded().length,2);
});

test('A retained assembly with no literal type still appears in discovery',()=>{
    const s=polyScene({v:1,nodes:[],valueContracts:true,types:{$reflection:{},
        $assemblyTypes:{Scene:{full:'Scene, Version=1.2.3.4'}}}},[],{});
    const list=s.call('Assemblies.CurrentAssemblies','GetLoadedAssemblies',null,[]);
    assert.equal(list.length,1);
    assert.equal(s.call('System.Reflection.Assembly','get_FullName',list[0],[]),'Scene, Version=1.2.3.4');
    assert.equal(s.call('System.Reflection.Assembly','GetTypes',list[0],[]).length,0);
});

for(const members of [false,true])test('declaring types of open parameters come from type metadata with members '+members,()=>{
    const r='System.Reflection.MemberInfo',a='!Outer+Orders`1:0',b='!Outer+Ranks`1:0';
    const types={$reflection:{},$typeFacts:{
        Outer:{},['IComparable<'+a+'>']:{arguments:[a]},['IComparable<'+b+'>']:{arguments:[b]},
        'Outer+Orders`1':{owner:'Outer',arguments:[a]},'Outer+Ranks`1':{owner:'Outer',arguments:[b]},
        [a]:{owner:'Outer+Orders`1',position:0,assign:['System.Object','IComparable<'+a+'>']},
        [b]:{owner:'Outer+Ranks`1',position:0,assign:['System.Object','IComparable<'+b+'>']}
    }};
    if(members)types.$members={Outer:{type:'Outer',fields:[]}};
    const s=polyScene({v:1,nodes:[],types,valueContracts:true},[],{});
    for(const arg of [a,b]){
        const parent=s.call(r,'get_DeclaringType',arg,[]);
        assert.equal(parent,types.$typeFacts[arg].owner);
        assert.equal(s.call(r,'get_DeclaringType',parent,[]),'Outer');
        assert.equal(s.call(r,'get_DeclaringType','Outer',[]),null);
        assert.equal(s.call('System.Type','GetGenericArguments',parent,[])[0],arg);
        assert.equal(s.call('System.Type','IsAssignableFrom',a,[arg]),+(arg===a));
        assert.equal(s.call('System.Type','IsAssignableFrom','IComparable<'+a+'>',[arg]),+(arg===a));
    }
});

test('open delegates dispatch per target and closed virtual delegates bind the most derived method',()=>{
    const n='System.Int32',a='Award',f='Shared',r='System.Reflection.MethodInfo';
    const types={
        $typeFacts:{Base:{base:'System.Object'},Round:{base:'Base',assign:['Base']},Final:{base:'Round',assign:['Round','Base']}},
        $reflection:{},$bindDelegates:{[a]:{args:[n],returns:n,type:a},[f]:{args:['Base',n],returns:n,type:f}},
        $delegates:[a,f]
    };
    for(const [id,key]of ['Base','Round','Final'].entries())types.$reflection[key]={
        name:key,full:key,assembly:'Game',methods:[{id,name:'Score',args:[n],returns:n,params:[[n,0]],
            result:[n,0],token:3+id,flags:20,dispatch:id===2?'Final#5':'Base#3'}]
    };
    const s=polyScene({v:1,nodes:[],types,valueContracts:true},
        [1,2,4].map(factor=>(_,[obj,x])=>obj.score+=factor*x));
    const method=key=>s.call('System.Type','GetMethod',key,['Score']);
    const base=method('Base'),round=method('Round');
    const bind=(type,...args)=>s.call(r,'CreateDelegate',base,[type,...args],'method');
    const first={$type:'Base',score:0},second={$type:'Round',score:0},third={$type:'Final',score:0};
    const shared=bind(f);
    assert.equal(s.broadcast(shared,[first,3]),3);
    assert.equal(s.broadcast(shared,[second,5]),10);
    // A hidden slot with the same name must not intercept this override.
    assert.equal(s.broadcast(shared,[third,2]),4);
    assert.equal(s.delegateMethod(shared),base);
    assert.throws(()=>s.broadcast(shared,[null,2]),e=>e.$type==='System.NullReferenceException');
    const closed=bind(a,second);
    assert.equal(s.delegateMethod(closed),round);
    const group={id:1,$type:a,receiver:second,args:1};
    assert.ok(s.equalDelegates(group,closed));
    assert.equal(s.boxes.hash(group),s.boxes.hash(closed));
    assert.equal(s.broadcast(closed,[4]),18);
    assert.equal(s.broadcast(s.combine(closed,group),[1]),22);
});
