import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play,polyScene} from '../tools/runtime.mjs';

const uid='UIElements.VisualElement',model='UIElements.DataBinding',field='UIElements.BaseField`1';
const pp='Unity.Properties.PropertyPath',prop='Unity.Properties.PropertyContainer',binding='UIElements.Binding';
const integer='System.Int32',str='System.String',flag='System.Boolean';

function panel(root={},types={},functions=[]){
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,i64:true,
        toolkit:{graphic:{mesh:'unit'}},panelData:true,collections:true,aspect:1.6,ortho:1,types:{$sources:types},
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{width:480,height:300,
            root:{rect:[0,0,480,300],...root}}}}]},functions);
    const doc=s.map[1].document;
    const el=(x,name,...args)=>s.call(uid,name,x,args);
    const path=value=>s.call(pp,'.ctor',null,[value]);
    const bind=(element,target,source,mode=2,trigger=1)=>{
        const m=s.call(model,'.ctor',null,[]);
        s.call(model,'set_dataSourcePath',m,[path(source)]);
        s.call(model,'set_bindingMode',m,[mode]);
        s.call(binding,'set_updateTrigger',m,[trigger]);
        el(element,'SetBinding',target,m);
        return m;
    };
    const add=kind=>{
        const e=s.call('UIElements.'+kind,'.ctor',null,[]);
        el(doc.root,'Add',e);
        return e;
    };
    return {s,doc,root:doc.root,tick:()=>s.tick(1/60),el,bind,path,add};
}
const sourceType={members:{mark:{type:integer,field:true},message:{type:str,field:true},lit:{type:flag,field:true}}};

test('The exported panel repeats 42 Unity data-binding updates across frame rates',()=>{
    const viewsReference=JSON.parse(readFileSync('Validation/Fixtures/views/reference.json'));
    const source=readFileSync('Validation/Interop/ViewsTrace.js','utf8');
    for(const clock of [[24],[60],[120],[20,120,45,75]]){
        const app=play('../Validation/Fixtures/views'),log=[];
        const run=runInNewContext(source+';polyExtension.beforeTick',{viewsReference,print:v=>log.push(v)});
        for(let i=0;i<55;i++){
            run(app.state);
            app.tick(1,1/clock[i%clock.length]);
        }
        assert.deepEqual(log,['[PolySpecs] UI Toolkit | 42 updates, 630 binding comparisons PASS']);
    }
});

test('A change-notifying source subscribes once, waits for the right member and version, then detaches',()=>{
    const sig={...sourceType,add_propertyChanged:0,remove_propertyChanged:1,GetViewHashCode:2};
    const {s,root,add,bind,el,tick}=panel({},{Meter:sig},[
        (r,[m,fn])=>{m.sub=r.combine(m.sub,fn)},
        (r,[m,fn])=>{m.sub=r.combine(m.sub,fn,true)},
        (r,[m])=>m.serial
    ]);
    const a={$type:'Meter',mark:2,serial:1},b={$type:'Meter',mark:5,serial:1};
    const show=add('Label');
    el(root,'set_dataSource',a);bind(show,'text','mark');tick();
    assert(a.sub&&!a.sub.chain);
    assert.equal(show.text,'2');
    a.mark=3;
    const notify=name=>s.broadcast(a.sub,[a,{propertyName:name}]);
    notify('mark');tick();assert.equal(show.text,'2');
    a.serial++;tick();assert.equal(show.text,'3');
    a.mark=4;a.serial++;notify('message');tick();assert.equal(show.text,'3');
    a.serial++;notify('mark');tick();assert.equal(show.text,'4');
    el(root,'set_dataSource',b);tick();
    assert.equal(show.text,'5');assert.equal(a.sub,null);assert(b.sub);
    el(show,'RemoveFromHierarchy');
    assert.equal(b.sub,null);assert.equal(show.panel,null);
    el(root,'Add',show);tick();
    assert(b.sub);el(show,'ClearBindings');
    assert.equal(b.sub,null);
});

test('Measured UXML binding records use inherited sources and report missing or invalid paths',()=>{
    const {s,root,tick,bind,el}=panel({children:[
        {type:'UIElements.Label',rect:[0,0,90,25],bindings:[{id:'text',sourcePath:'mark',mode:2,trigger:1}]},
        {type:'UIElements.Toggle',rect:[0,25,90,25],bindings:[{id:'value',sourcePath:'lit',mode:0,trigger:1}]}
    ]},{Meter:sourceType});
    const m={$type:'Meter',mark:3,lit:1};
    el(root,'set_dataSource',m);tick();
    const [label,toggle]=root.children;
    assert.equal(label.text,'3');assert.equal(toggle.value,1);
    s.call(field,'set_value',toggle,[0]);tick();assert.equal(m.lit,0);
    const last=s.ref([],0);
    assert.equal(el(label,'TryGetLastBindingToUIResult','text',last),1);
    assert.equal(s.get(last).status,0);
    bind(label,'text','missing');tick();
    el(label,'TryGetLastBindingToUIResult','text',last);
    assert.equal(s.get(last).status,1);
    assert.equal(label.text,'3');
    el(root,'set_dataSource',null);tick();
    el(label,'TryGetLastBindingToUIResult','text',last);assert.equal(s.get(last).status,2);
    assert.equal(el(label,'GetBindingInfos').length,1);
    el(label,'ClearBinding','text');
    assert.equal(el(label,'TryGetLastBindingToUIResult','text',last),0);
});

test('Local converters run both ways with managed references and stay scoped to the binding',()=>{
    const {s,root,add,bind,tick,el}=panel({},{Meter:sourceType},[
        (r,[n])=>r.get(n)+1,(r,[n])=>r.get(n)-1
    ]);
    const m={$type:'Meter',mark:4};
    el(root,'set_dataSource',m);
    const level=add('SliderInt'),other=add('SliderInt');
    const b=bind(level,'value','mark',0);
    for(const [i,side] of ['sourceToUiConverters','uiToSourceConverters'].entries()){
        const group=s.call(model,'get_'+side,b,[]);
        s.call('UIElements.ConverterGroup','AddConverter',group,[{id:i,args:1}],integer+'|'+integer);
    }
    bind(other,'value','mark');
    tick();assert.equal(level.value,5);assert.equal(other.value,4);
    s.call(field,'set_value',level,[7]);tick();
    assert.equal(m.mark,6);assert.equal(other.value,6);
    assert.equal(level.value,7);
});

test('Property paths combine names, indices and string keys, with bounds checks and struct write-back',()=>{
    let copies=0;
    const types={Model:{members:{vector:{type:'Vector3',get:0,set:1},row:{type:'Meter[]',field:true},
        byName:{type:'System.Collections.Generic.Dictionary`2',field:true}}},Meter:sourceType};
    const {s,path}=panel({},types,[(r,[o])=>({...o.point}),(r,[o,v])=>{o.point=v;copies++}]);
    const row=[{$type:'Meter',mark:4}],byName=s.collections.create('Dictionary');
    s.collections.call('System.Collections.Generic.Dictionary`2','Add',byName,['north',row[0]]);
    const m={$type:'Model',point:{x:1,y:2,z:3},row,byName};
    const call=(n,...args)=>s.call(pp,n,null,args);
    const p=call('Combine',call('FromName','byName'),call('AppendName',call('FromKey','north'),'mark'));
    assert.equal(p.path,'byName["north"].mark');
    assert.equal(call('SubPath',p,0,2).path,'byName["north"]');
    assert.equal(call('Pop',p).path,'byName["north"]');
    const read=route=>s.call(prop,'GetValue',null,[s.ref([m],0),s.ref([route],0)],'Model|System.Int32');
    assert.equal(read(p),4);assert.equal(read(path('row[0].mark')),4);
    const put=(name,n,code)=>s.call(prop,'TrySetValue',null,[m,path(name),n,code],'Model|System.Single');
    const code=s.ref([],0);
    assert.equal(put('vector.y',7,code),1);assert.equal(s.get(code),0);
    assert.equal(m.point.y,7);assert.equal(copies,1);
    assert.equal(put('row[1].mark',8,code),0);assert.equal(s.get(code),4);
    assert.equal(put('__proto__.mark',9,code),0);
    assert.equal({}.mark,undefined);
    assert.throws(()=>path('row[-1]'),/bad path/);
});

test('removing a bound row clears both results until the new panel schedules the next update',()=>{
    const {s,root,tick,bind,el}=panel({children:[{type:'UIElements.Toggle',rect:[0,0,80,32]}]},{Meter:sourceType});
    const row=root.children[0],first={$type:'Meter',lit:0},second={$type:'Meter',lit:0};
    el(root,'set_dataSource',first);
    const b=bind(row,'value','lit',0);
    tick();
    s.call(field,'set_value',row,[1]);tick();
    const last=s.ref([],0),read=t=>el(row,'TryGetLastBindingTo'+t+'Result','value',last);
    assert.equal(first.lit,1);assert.equal(read('UI'),1);assert.equal(read('Source'),1);
    el(row,'RemoveFromHierarchy');tick();
    assert.equal(el(row,'GetBinding','value'),b);
    assert.equal(read('UI'),0);assert.equal(read('Source'),0);
    el(root,'set_dataSource',second);el(root,'Add',row);
    assert.equal(read('UI'),0);
    tick();
    assert.equal(read('UI'),1);assert.equal(read('Source'),0);
    assert.equal(row.value,0);assert.equal(first.lit,1);
});
