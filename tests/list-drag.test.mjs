import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const api='UIElements.',M=polyMath();

function setup(children=[]){
    const table=[];
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,panelPointers:true,lists:true,trees:true,listDrag:true,scrollers:true,
        clip:true,resourceIndex:true,files:true,entityBits:64,scroll:true,collections:true,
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
    const hit=(e,held=false,y=0,x=0)=>{
        const w=s.world(e.node),p=s.project(e.node,M.v(x,-y),false);
        const dir=M.rotate(w.q,M.v(0,0,1)),origin=M.sub(p,M.scale(dir,.4));
        s.spatial.update({slot:2,mode:1,x:.5,y:.5,held,strength:+held,ray:[...M.ar(origin),...M.ar(dir)]});
        tick();
    };
    const view=(e,key,...args)=>call('BaseVerticalCollectionView',key,e,...args);
    const item=(e,i)=>view(e,'GetRootElementForIndex',i);
    function make(src,key='ListView'){
        const e=key==='TreeView'?create(key):create(key,src,32);
        Object.assign(e.style,{width:224,height:160});
        view(e,'set_fixedItemHeight',32);
        view(e,'set_reorderable',1);
        add(root,e);
        tick();return e;
    }
    const drag=(a,b,y=-14)=>{hit(a);hit(a,true);hit(b,true,y);hit(b,false,y);tick()};
    tick();return {s,root,ve,create,call,fn,tick,add,hit,view,item,make,drag};
}

test('a tracked hand moves selected rows as a block, keeps the press out of click and scroll, and releases capture',()=>{
    const {view,make,item,hit,fn,s,tick}=setup(),source=['A','B','C','D','E','F'];
    const e=make(source),changes=[],clicked=[];
    view(e,'set_selectionType',2);
    view(e,'SetSelection',[0,2]);
    view(e,'add_itemIndexChanged',fn((a,b)=>changes.push([a,b])));
    view(e,'add_itemsChosen',fn(v=>clicked.push(v)));
    const from=item(e,0),to=item(e,3);
    hit(from);hit(from,true);hit(to,true,14);
    assert.ok(s.toolkit.input.capture(24)===e);
    assert.equal(e.list.insertMark?.active,true);
    hit(to,false,14);tick();
    assert.deepEqual(source.slice(),['B','D','A','C','E','F']);
    assert.deepEqual([...view(e,'get_selectedIndices')],[2,3]);
    assert.deepEqual(changes,[[2,3],[0,2]]);
    assert.equal(clicked.length,0);
    assert.equal(e.body.p.y,0);
    assert.equal(s.toolkit.input.capture(24),undefined);
});

test('refusing, cancelling or replacing the source of a drag never reorders stale rows',()=>{
    const {view,make,item,hit,fn,s,tick,drag}=setup(),source=['A','B','C','D'];
    const e=make(source);
    let allowed=false,down=0;
    view(e,'add_canStartDrag',fn(a=>{down++;assert.equal(a.id,0);return +allowed}));
    drag(item(e,0),item(e,3));
    assert.equal(down,1);allowed=true;
    hit(item(e,0));hit(item(e,0),true);hit(item(e,3),true,-14);
    assert.ok(s.toolkit.input.capture(24)===e);
    s.spatial.update({slot:2,mode:0,held:false});tick();
    assert.deepEqual(source,['A','B','C','D']);
    const copy=source.slice();
    hit(item(e,0));hit(item(e,0),true);hit(item(e,3),true,-14);
    view(e,'set_itemsSource',copy);
    hit(item(e,3),false,-14);tick();
    assert.deepEqual(copy,source);
});

test('custom drag handlers share object identity, ids, paths and payload across two collections',()=>{
    const {view,make,item,fn,s,drag,root,call,tick,hit}=setup(),source=['Gem','Jade'],dest=['Row'];
    root.style.flexDirection=2;
    const a=make(source),b=make(dest),messages=[],token={count:42};
    view(a,'set_reorderable',0);view(b,'set_reorderable',0);tick();
    view(a,'add_canStartDrag',fn(d=>{messages.push('can');return +(d.draggedElement===item(a,1))}));
    const read=(x,op,...args)=>call('DragAndDropData',op,x,...args);
    view(a,'add_setupDragAndDrop',fn(d=>{
        messages.push('setup');
        assert.deepEqual([...d.selectedIds],[1]);
        const data=call('StartDragArgs','.ctor',null,'Pick',1);
        assert.equal(call('StartDragArgs','get_title',data),'Pick');
        const set=(op,...args)=>call('StartDragArgs',op,data,...args);
        set('SetGenericData','cargo',token);set('SetPaths',['Inventory/Jade']);
        set('SetUnityObjectReferences',[s.map[1].components.GameObject]);
        return data;
    }));
    view(b,'add_dragAndDropUpdate',fn(d=>{
        assert.equal(d.dropPosition,0);assert.equal(d.insertAtIndex,0);
        const data=d.dragAndDropData;
        assert.ok(read(data,'get_source')===a);
        assert.ok(read(data,'GetGenericData','cargo')===token);
        assert.equal(read(data,'get_paths')[0],'Inventory/Jade');
        assert.equal(read(data,'get_entityIds').length,1);
        assert.ok(read(data,'get_unityObjectReferences')[0]===s.map[1].components.GameObject);
        assert.equal(d.target,'Row');
        read(data,'SetGenericData','visited','ok');
        messages.push('visit');return 1;
    }));
    view(b,'add_handleDrop',fn(d=>{
        assert.equal(read(d.dragAndDropData,'GetGenericData','visited'),'ok');
        assert.equal(read(d.dragAndDropData,'get_visualMode'),1);
        messages.push('drop');return 1;
    }));
    drag(item(a,1),item(b,0),0);
    assert.deepEqual(messages,['can','setup','visit','drop']);
    messages.length=0;
    const origin=item(a,1),destRow=item(b,0);
    hit(origin);hit(origin,true);hit(destRow,true,0);
    assert.deepEqual(messages,['can','setup']);
    hit(destRow,true,1);
    assert.deepEqual(messages,['can','setup','visit']);
    hit(destRow,false,1);tick();
    assert.deepEqual(messages,['can','setup','visit','visit','drop']);
    assert.deepEqual(source,['Gem','Jade']);assert.deepEqual(dest,['Row']);
});

test('rejecting a drop suppresses the built-in move and returning None delegates to it',()=>{
    const {view,make,item,fn,drag}=setup(),source=['A','B','C','D'];
    const e=make(source);
    let status=3,drop=0;
    view(e,'add_handleDrop',fn(d=>{drop++;assert.equal(d.insertAtIndex,3);return status}));
    drag(item(e,0),item(e,3));assert.deepEqual(source,['A','B','C','D']);
    status=0;drag(item(e,0),item(e,3));assert.deepEqual(source.slice(),['B','C','A','D']);
    assert.equal(drop,2);
});

test('tree drags use stable IDs, move subtrees intact and reject dropping on descendants',()=>{
    const {view,make,item,tick,create,drag,s,fn}=setup(),e=make(null,'TreeView');
    const tree=(op,...args)=>s.call(api+'BaseTreeView',op,e,args,'System.String');
    const leaf=(id,children=null)=>create('TreeViewItemData`1',id,'Row '+id,children);
    const parent=id=>tree('GetParentId',id);
    const updates=[];
    view(e,'add_handleDrop',fn(d=>{updates.push([d.parentId,d.childIndex,d.dropPosition]);return 0}));
    tree('SetRootItems',[leaf(14,[leaf(9),leaf(8)]),leaf(21),leaf(12)]);
    tree('ExpandItem',14,0);tick();
    drag(item(e,0),item(e,1),0);
    assert.equal(parent(14),-1);
    drag(item(e,0),item(e,3),0);
    assert.equal(parent(14),21);
    assert.equal(parent(9),14);assert.equal(parent(8),14);
    assert.deepEqual(updates,[[9,-1,0],[21,-1,0]]);
    assert.equal(tree('GetIdForIndex',0),21);
    assert.equal(tree('GetIdForIndex',1),14);
});

test('holding by the bottom edge scrolls through recycled rows with the same captured hand',()=>{
    const {view,item,make,hit,tick,s}=setup();
    const src=Array.from({length:50},(_,i)=>'Slot '+i),e=make(src);
    const first=item(e,0);
    hit(first);hit(first,true);hit(e,true,77);
    for(let i=0;i<38;i++)tick();
    assert.ok(e.body.p.y>160,'scroll without pointer motion');
    assert.ok(s.toolkit.input.capture(24)===e);
    assert.ok(!item(e,0),'original row recycled');
    hit(e,true,4);
    const edge=Math.floor((e.body.p.y+118)/32)*32-e.body.p.y;
    hit(e,false,edge-80);tick();
    assert.ok(src.indexOf('Slot 0')>=9);
    assert.ok(e.list.visible.size<10);
    assert.equal(view(e,'get_selectedIndex'),src.indexOf('Slot 0'));
});

test('animated list follows the held row, then settles and honours explicit wide content',()=>{
    const {view,make,item,hit,tick,call,fn,create}=setup();
    const source=['A','B','C','D'],e=make(source);
    call('ListView','set_makeItem',e,fn(()=>{
        const r=create('Label','wide');r.style.width=420;return r;
    }));
    view(e,'set_horizontalScrollingEnabled',1);call('BaseListView','set_reorderMode',e,1);tick();
    assert.equal(item(e,0).bounds.width,420);
    assert.ok(e.node.scroll.horizontal);
    hit(e,false,-64,-16);hit(e,true,-64,-16);hit(e,true,21,-16);
    for(let i=0;i<5;i++)tick();
    assert.ok(item(e,0).row.dragOffset>80);
    assert.ok(item(e,2).row.dragOffset<0);
    hit(e,false,21,-16);
    for(let i=0;i<18;i++)tick();
    assert.deepEqual(source.slice(),['B','C','A','D']);
    assert.equal(item(e,0).row.dragOffset,0);
    view(e,'set_horizontalScrollingEnabled',0);tick();
    assert.equal(item(e,0).bounds.width,224);
    assert.equal(e.node.scroll.horizontal,false);
});

test('pooled pointer events perform a move and release mouse capture without a trailing click',()=>{
    const {view,make,item,s}=setup(),source=['Left','Middle','Right'],e=make(source);
    function press(name,type,y){
        const evt={$type:'Event',type,rawType:type,button:0,clickCount:1,mousePosition:M.v2(54,y)};
        const event=s.call(api+'PointerEventBase`1','GetPooled',null,[evt],api+'Pointer'+name+'Event');
        s.call(api+'CallbackEventHandler','SendEvent',item(e,0),[event]);
    }
    press('Down',0,16);press('Move',3,41);press('Move',3,93);
    assert.ok(s.toolkit.input.capture(0)===e);
    press('Up',1,93);
    assert.equal(s.toolkit.input.capture(0),undefined);
    assert.deepEqual(source.slice(),['Middle','Right','Left']);
    assert.equal(view(e,'get_selectedIndex'),2);
    press('Down',0,16);press('Up',1,16);
    assert.equal(view(e,'get_selectedIndex'),0);
});

test('drag targets follow asymmetric row margins even when a row is rebound',()=>{
    const {make,item,ve,tick}=setup(),list=make(['A','B','C']),row=item(list,1);
    Object.assign(row.style,{marginLeft:2,marginRight:4});
    ve(row,'MarkDirtyRepaint');tick();
    assert.deepEqual({...row.bounds},{x:2,y:32,width:218,height:32});
    row.style.marginLeft=7;
    ve(row,'MarkDirtyRepaint');tick();
    assert.deepEqual({...row.bounds},{x:7,y:32,width:213,height:32});
});
