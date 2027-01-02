import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function fixture(overrides={}){
    const types={$objectNames:{GameObject:'UnityEngine.GameObject',Camera:'UnityEngine.Camera',
        'Labs.Heading':'Labs.Heading',Texture2D:'UnityEngine.Texture2D'},...overrides};
    const s=polyScene({v:1,valueContracts:true,types,nodes:[{id:1,name:'Anchor',camera:true}]},[]);
    const obj=s.map[1].components.GameObject;
    const label=a=>s.call('System.Object','ToString',a,[]);
    const fmt=a=>s.call('System.String','Format',null,['<{0}>',a]);
    const base=a=>s.call('Object','ToString',a,[]);
    return {s,obj,label,fmt,base};
}

test('Engine object text uses the current node name and the concrete component type',()=>{
    const {s,obj,label,fmt,base}=fixture();
    const camera=s.map[1].components.Camera;
    const heading={$node:s.map[1],$type:'Labs.Heading'};
    assert.equal(label(obj),'Anchor (UnityEngine.GameObject)');
    assert.equal(base(camera),'Anchor (UnityEngine.Camera)');
    assert.equal(fmt(heading),'<Anchor (Labs.Heading)>');
    const copy=s.call('Object','Instantiate',null,[obj]);
    s.call('Object','set_name',obj,['Overlook']);
    assert.equal(label(copy),'Anchor(Clone) (UnityEngine.GameObject)');
    assert.equal(label(camera),'Overlook (UnityEngine.Camera)');
    s.call('Object','DestroyImmediate',null,[obj]);
    assert.equal(label(obj),'null');
    assert.equal(fmt(camera),'<null>');
    assert.equal(base(heading),'null');
    assert.equal(fmt(null),'<>');
    assert.equal(label(copy),'Anchor(Clone) (UnityEngine.GameObject)');
});

test('Managed ToString can call the native base implementation without recursion',()=>{
    const {s,label,fmt,base}=fixture({$objectSlots:{ToString:'text'},$dispatch:{text:{'Labs.Heading':22}}});
    const a={$node:s.map[1],$type:'Labs.Heading'};
    let calls=0;
    s.run=(slot,args)=>{
        assert.equal(slot,22);
        assert.equal(args[0],a);
        assert.ok(++calls<=3,'nonvirtual calls must not redispatch');
        return '['+base(args[0])+']';
    };
    assert.equal(base(a),'Anchor (Labs.Heading)');
    assert.equal(label(a),'[Anchor (Labs.Heading)]');
    assert.equal(fmt(a),'<[Anchor (Labs.Heading)]>');
    a.$dead=true;
    assert.equal(label(a),'[null]');
    assert.equal(calls,3);
});

test('Empty asset names, native namespaces and CLR-only references remain distinct',()=>{
    const {label,fmt}=fixture({constructor:true});
    assert.equal(label({$type:'Texture2D',name:''}),' (UnityEngine.Texture2D)');
    assert.equal(fmt({$type:'Texture2D',name:'Sky'}),'<Sky (UnityEngine.Texture2D)>');
    assert.equal(label({$asset:true,$type:'Mesh',name:'Unit'}),'Unit (UnityEngine.Mesh)');
    assert.equal(label({$type:'Labs.Record',name:'Settings'}),'Labs.Record');
    assert.equal(label({$type:'constructor',$node:{name:'Nested'}}),'Nested (constructor)');
});
