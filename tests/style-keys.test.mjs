import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

// Values come from the exported program's JS realm, including copied out parameters.
function same(a,b){assert.deepEqual(structuredClone(a),structuredClone(b))}

const type='UIElements.UniqueStyleString',ve='UIElements.VisualElement';
function app(uniqueNames=true){
    const s=polyScene({v:1,ui:true,valueContracts:true,styleSheets:true,managedText:true,spans:true,
        origin:[0,0,0],rotation:[0,0,0,1],scale:100,aspect:1.5,ortho:1,
        toolkit:{graphic:{mesh:'unit'},uniqueNames},
        nodes:[{id:1,document:{enabled:true,layout:{width:300,height:200,root:{
            name:'Board',rect:[0,0,300,200],children:[{name:'Bay',classes:['base'],rect:[0,0,40,60]}]
        }}}}]},[]);
    const e=s.map[1].document.root.children[0];
    const key=(value)=>s.call(type,'.ctor',null,[value]);
    const send=(x,name,...args)=>s.call(type,name,x,args);
    const run=(name,...args)=>s.call(ve,name,e,args);
    function lookup(text){
        const output=[key('backup')];
        const ok=send(null,'TryGet',text,s.ref(output,0));
        return [ok,output[0]];
    }
    return {s,e,key,run,send,lookup};
}

test('style names preserve null, empty and unknown values without interning a failed lookup',()=>{
    const {s,key,lookup,send}=app();
    const nil=s.zero(type),empty=key('');
    same(key(null),nil);
    same(lookup(null),[1,nil]);
    same(lookup(''),[1,empty]);
    same(lookup('not-yet'),[0,nil]);
    same(lookup('not-yet'),[0,nil]);
    assert.equal(send(nil,'get_IsNull'),1);
    assert.equal(send(nil,'get_IsEmpty'),0);
    assert.equal(send(empty,'get_IsNull'),0);
    assert.equal(send(empty,'get_IsEmpty'),1);
    assert.equal(send(empty,'IsNullOrEmpty'),1);
    assert.equal(send(nil,'ToString'),null);
    assert.equal(send(nil,'IsSame',null),1);
    assert.equal(send(empty,'IsSame',null),0);
    assert.equal(send(empty,'ToString'),'');
    const value=key('not-yet');
    assert.equal(send(value,'IsNullOrEmpty'),0);
    same(lookup('not-yet'),[1,value]);
    same(app().lookup('not-yet'),[0,nil]);
});

test('class changes accept pairs, params and sliced read-only spans and enumerate unique entries by id',()=>{
    const {s,e,key,run,lookup,send}=app();
    const first=key('zeta'),second=key('alpha'),unused=key('never');
    assert.ok(send(first,'get_id')<send(second,'get_id'));
    assert.equal(lookup('base')[0],1);
    assert.equal(lookup('Bay')[0],1);
    run('set_name','New Bay');
    assert.equal(lookup('New Bay')[0],1);
    run('RemoveFromClassList','absent');
    assert.equal(lookup('absent')[0],0);
    assert.equal(run('ClassListContains','absent'),0);
    assert.equal(lookup('absent')[0],0);
    run('AddToClassList',second,second);
    run('AddToClassList',[second,key(null),key('')]);
    run('AddToClassList',['birch','zeta','birch',null,'']);
    run('AddToClassList','cedar','pine');
    run('AddToClassList',{$type:'System.ReadOnlySpan`1',values:[unused,first,key('beech'),unused],first:1,length:2});
    same(run('GetClasses'),['base','zeta','alpha','birch','cedar','pine','beech']);
    same(run('GetClassNames'),run('GetClasses').map(key));
    assert.equal(run('ClassListContains',first),1);
    assert.equal(run('ClassListContains',unused),0);
    assert.equal(run('ClassListContains',key(null)),0);
    run('ToggleInClassList',second);
    run('RemoveFromClassList',first);
    run('EnableInClassList',unused,false);
    same(run('GetClasses'),['base','birch','cedar','pine','beech']);
    run('EnableInClassList',second,true);
    run('AddToClassList',first);
    assert.equal(run('GetClasses')[1],'zeta');
    const snapshot=run('GetClassNames');
    run('ClearClassList');
    assert.equal(snapshot.length,7);
    assert.equal(run('GetClassNames').length,0);
    assert.throws(()=>s.call(ve,'AddToClassList',e,[null],null,'System.String[]'),/Missing class names/);
});

test('style keys work through references, boxed object equality, formatting and hashing',()=>{
    const {s,key,send}=app();
    const a=key('nova'),b=key('Nova'),slot=[s.zero(type)];
    s.call(type,'.ctor',s.ref(slot,0),['nova']);
    same(slot[0],a);
    assert.equal(send(null,'op_Equality',slot[0],a),1);
    assert.equal(send(null,'op_Inequality',a,b),1);
    assert.equal(send(a,'Equals','nova'),0);
    assert.equal(send(a,'IsSame','nova'),1);
    assert.equal(send(a,'GetHashCode'),a.id);
    const box=s.boxes.wrap(type,a),again=s.boxes.wrap(type,key('nova'));
    assert.equal(send(a,'Equals',box),1);
    assert.equal(s.boxes.equal(box,again),true);
    assert.equal(s.boxes.equal(again,s.boxes.wrap(type,b)),false);
    assert.equal(s.call('System.Object','GetHashCode',box,[]),a.id);
    assert.equal(s.call('System.Object','ToString',box,[]),'nova');
    assert.equal(s.call('System.String','Concat',null,[box,'--on']),'nova--on');
    assert.equal(s.call('System.String','Concat',null,[s.boxes.wrap(type,key(null)),'!']),'!');
});

test('legacy Unity class enumeration retains insertion order',()=>{
    const {key,run}=app(false);
    const one=key('one'),two=key('two');
    run('AddToClassList',two,one);
    same(run('GetClasses'),['base','two','one']);
});
