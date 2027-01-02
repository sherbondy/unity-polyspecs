import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const api='UIElements.',M=polyMath();

function setup(children=[]){
    const table=[];
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,panelGroups:true,host:{},
        i64:true,panelNavigation:true,styleSheets:true,xr:{hands:true},toolkit:{graphic:{mesh:'unit'}},aspect:1.6,ortho:1,
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{width:480,height:300,
            root:{rect:[0,0,480,300],children}}}}]},table);
    const root=s.map[1].document.panel.root;
    const call=(kind,key,x,...args)=>s.call(api+kind,key,x,args);
    const ve=(x,key,...args)=>call('VisualElement',key,x,...args);
    const create=(kind,...args)=>call(kind,'.ctor',null,...args);
    const tick=()=>s.tick(1/60);
    const fn=f=>({id:table.push((_,args)=>f(...args))-1});
    const add=(parent,child)=>{ve(parent,'Add',child);return child};
    const hit=(e,held)=>{
        const w=s.world(e.node),p=s.project(e.node,M.v(0,0),false);
        const dir=M.rotate(w.q,M.v(0,0,1)),origin=M.sub(p,M.scale(dir,.4));
        s.spatial.update({slot:2,mode:1,x:.5,y:.5,held,strength:+held,ray:[...M.ar(origin),...M.ar(dir)]});
        tick();
    };
    tick();
    return {s,root,ve,create,call,fn,tick,add,hit};
}

test('foldouts expose authored children through unity-content and sync silent and interactive changes',()=>{
    const {s,root,ve,create,call,fn,tick,add,hit}=setup();
    const f=add(root,create('Foldout'));
    const fold=(key,...args)=>call('Foldout',key,f,...args);
    fold('set_text','Inventory');
    Object.assign(f.style,{width:200,height:121});
    const child=add(f,create('Button'));
    Object.assign(child.style,{width:110,height:25});
    const header=f.children[0],body=fold('get_contentContainer');
    const changed=[];
    s.call(api+'INotifyValueChangedExtensions','RegisterValueChangedCallback',null,
        [f,fn(evt=>changed.push([evt.previousValue,evt.newValue]))],'System.Boolean');
    tick();
    assert.equal(header.text,'Inventory');
    assert.equal(ve(f,'get_childCount'),1);
    assert.ok(ve(f,'ElementAt',0)===child&&child.parent===body);
    assert.equal(body.name,'unity-content');
    assert.equal(fold('get_value'),1);
    assert.equal(header.value,1);
    fold('SetValueWithoutNotify',0);tick();
    assert.equal(header.value,0);
    assert.equal(body.style.display,1);
    assert.deepEqual(changed,[]);
    const key=(e,d)=>s.toolkit.input.emit(e,'NavigationMove',{direction:d},true);
    assert.ok(key(header,3).stopped);
    assert.equal(body.style.display,0);
    assert.deepEqual(changed,[]);
    assert.ok(key(header,1).stopped);
    s.toolkit.input.emit(header,'NavigationSubmit',{},true);
    tick();
    assert.deepEqual(changed,[[0,1]]);
    assert.ok(header.bounds.height>0&&header.bounds.width>0);
    hit(header,false);hit(header,true);hit(header,false);
    assert.deepEqual(changed,[[0,1],[1,0]]);
    fold('set_toggleOnLabelClick',0);
    hit(header,false);hit(header,true);hit(header,false);
    assert.equal(fold('get_value'),0);
    fold('set_focusable',0);
    assert.equal(+header.focusable,0);
    call('Focusable','set_focusable',f,1);
    assert.equal(+header.focusable,1);
    call('Focusable','set_focusable',f,0);
    assert.equal(+header.focusable,0);
    assert.equal(fold('get_toggleOnLabelClick'),0);
});

test('standalone radio scopes follow nested group boxes and release membership on reparent',()=>{
    const {root,create,ve,add,call,s,tick}=setup();
    const left=add(root,create('GroupBox','Tools'));
    const right=add(root,create('GroupBox','Finishes'));
    const a=add(left,create('RadioButton','Sail'));
    const b=add(add(left,create('VisualElement')),create('RadioButton','Spar'));
    const c=add(right,create('RadioButton','Satin'));
    const radio=(e,value)=>call('RadioButton','set_value',e,value);
    const flags=()=>[a.value,b.value,c.value];
    tick();
    assert.equal(call('GroupBox','get_text',left),'Tools');
    assert.equal(ve(left,'get_childCount'),3);
    assert.equal(call('BaseField\x601','get_label',b),'Spar');
    radio(a,1);radio(c,1);
    assert.deepEqual(flags(),[1,0,1]);
    radio(b,1);
    assert.deepEqual(flags(),[0,1,1]);
    call('GroupBox','set_text',left,'');
    assert.equal(ve(left,'get_childCount'),2);
    add(right,b);
    tick();
    radio(c,1);
    assert.deepEqual(flags(),[0,0,1]);
    s.toolkit.input.emit(c,'NavigationSubmit',{},true);
    assert.equal(c.value,1);
    radio(a,1);
    assert.deepEqual(flags(),[1,0,1]);
    call('RadioButton','SetValueWithoutNotify',c,0);
    assert.deepEqual(flags(),[1,0,0]);
});

test('radio choices and authored options share one index and retain child identity across label changes',()=>{
    const {s,root,create,call,fn,tick,ve,add,hit}=setup();
    const g=create('RadioButtonGroup','Pilot',['Ada','Kai','Ray']);
    Object.assign(g.style,{width:300,height:170});
    const method=(key,...args)=>call('RadioButtonGroup',key,g,...args);
    const set=v=>call('BaseField\x601','set_value',g,v);
    const custom=add(g,create('RadioButton'));
    call('BaseBoolField','set_text',custom,'Guest');
    const events=[];
    s.call(api+'INotifyValueChangedExtensions','RegisterValueChangedCallback',null,
        [g,fn(evt=>events.push([evt.previousValue,evt.newValue]))],'System.Int32');
    assert.equal(g.value,-1);
    method('SetValueWithoutNotify',1);
    assert.deepEqual(events,[]);
    add(root,g);tick();
    const buttons=g.generated.children;
    const flags=()=>[...buttons,custom].map(b=>b.value);
    const kai=buttons[1];
    assert.equal(ve(g,'get_childCount'),1);
    assert.equal(custom.text,'Guest');
    assert.ok(custom.parent===method('get_contentContainer'));
    assert.deepEqual(flags(),[0,1,0,0]);
    set(3);assert.deepEqual(flags(),[0,0,0,1]);
    set(3);assert.deepEqual(events,[[1,3]]);
    method('SetValueWithoutNotify',0);
    assert.deepEqual(flags(),[1,0,0,0]);
    assert.deepEqual(events,[[1,3]]);
    s.toolkit.input.emit(kai,'NavigationSubmit',{},true);
    tick();
    assert.deepEqual(flags(),[0,1,0,0]);
    assert.deepEqual(events,[[1,3],[0,1]]);
    method('set_choices',['Uma','River']);
    tick();
    assert.ok(buttons[1]===kai);
    assert.equal(kai.text,'River');
    const labels=method('get_choices');
    assert.deepEqual(Array.from(labels.$sequence()),['Uma','River','Guest']);
    call('BaseBoolField','set_text',custom,'Visitor');
    assert.deepEqual(Array.from(labels.$sequence()),['Uma','River','Visitor']);
    assert.deepEqual(flags(),[0,1,0]);
    assert.ok(kai.bounds.height>0&&kai.bounds.width>0);
    hit(buttons[0],false);hit(buttons[0],true);hit(buttons[0],false);
    assert.equal(g.value,0);
    hit(buttons[0],true);hit(buttons[0],false);
    assert.equal(g.value,0);
    set(2);
    ve(custom,'RemoveFromHierarchy');
    assert.equal(g.value,-1);
    assert.equal(custom.value,1);
    assert.deepEqual(Array.from(labels.$sequence()),['Uma','River']);
    assert.deepEqual(events.at(-1),[2,-1]);
    assert.deepEqual(Array.from(buttons,b=>b.value),[0,0]);
});

test('exported groups restore initial state, depth styles and hidden content when cloned',()=>{
    const {root,ve,tick,call}=setup([{type:api+'Foldout',text:'Items',value:1,rect:[0,0,300,200],
        children:[{type:api+'Foldout',value:0,text:'Modifiers',rect:[0,0,260,165],
            children:[{type:api+'RadioButtonGroup',label:'Mode',choices:['Speed','Mass'],value:2,
                rect:[0,0,230,110],children:[{type:api+'RadioButton',text:'Size'}]}]}]}]);
    const child=e=>ve(e,'ElementAt',0);
    const outer=child(root),inner=child(outer),g=child(inner);
    assert.ok(outer.classes.has('unity-foldout--depth-0'));
    assert.ok(inner.classes.has('unity-foldout--depth-1'));
    assert.equal(inner.content.style.display,1);
    assert.equal(g.value,2);
    call('Foldout','set_value',inner,1);
    tick();
    assert.equal(inner.content.style.display,0);
    assert.ok(child(g).checkedState);
    assert.equal(child(g).text,'Size');
});
