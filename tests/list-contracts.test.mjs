import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const ui='UIElements.',int='System.Int32';
function rows(data,options={}){
    const ops={element:[int,1]},calls=[],events=[],reads=[],model={$type:'Ledger',values:data};
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,clip:true,scroll:true,
        lists:true,scrollers:true,collections:true,valueContracts:true,types:{$listAccess:{Ledger:ops}},
        toolkit:{graphic:{mesh:'unit'}},aspect:1.6,ortho:1,
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{width:480,height:300,
            root:{rect:[0,0,480,300],children:[{type:ui+'ListView',rect:[20,40,420,200],list:{fixedItemHeight:24}}]}}}}]},calls);
    const list=s.map[1].document.panel.root.children[0],controller=list.list.controller;
    const run=(key,...args)=>s.call(ui+'BaseVerticalCollectionView',key,list,args);
    const edit=(key,...args)=>s.call(ui+'BaseListViewController',key,controller,args);
    const install=(name,fn)=>ops[name]=calls.push((_,[x,...args])=>{
        assert.equal(x,model);
        return fn(...args);
    })-1;
    const unbox=x=>s.boxes.read(int,x);
    install('get_Count',()=>data.length);
    install('get_Item',i=>{reads.push(i);return s.boxes.wrap(int,data[i])});
    install('set_Item',(i,v)=>{
        if(options.readOnly)throw s.exception('read only','System.NotSupportedException');
        data[i]=unbox(v);events.push([i,data[i]]);
    });
    install('Add',v=>data.push(unbox(v))-1);
    install('Clear',()=>{data.length=0});
    install('RemoveAt',i=>{events.push(['removed',i]);data.splice(i,1)});
    install('get_IsReadOnly',()=>+!!options.readOnly);
    install('get_IsFixedSize',()=>+!!options.fixed);
    run('set_itemsSource',model);
    return {s,run,edit,data,events,reads,model,unbox,list,tick:()=>s.tick(1/60)};
}

test('IList selection and recycled rows read the live source with bounded indexing',()=>{
    const r=rows(Array.from({length:40000},(_,i)=>i*2));
    r.tick();
    assert.equal(r.run('get_itemsSource'),r.model);
    assert.equal(r.edit('GetItemsCount'),40000);
    assert.equal(r.edit('GetItemForIndex',-1),null);
    assert.equal(r.edit('GetItemForIndex',40000),null);
    assert.ok(r.reads.length>0&&r.reads.length<100);
    assert.equal(r.list.list.visible.get(1).text,'2');
    r.run('set_selectedIndex',1);
    assert.equal(r.unbox(r.run('get_selectedItem')),2);
    r.data[1]=87;
    r.run('RefreshItem',1);
    assert.equal(r.list.list.visible.get(1).text,'87');
    assert.equal(r.unbox(r.run('get_selectedItem')),87);
    assert.ok(r.reads.length<150);
});

test('controller moves publish every IList setter in Unity order and edits preserve identity',()=>{
    const r=rows([1,2,3,4]);
    r.edit('Move',0,3);
    assert.deepEqual(r.data,[2,3,4,1]);
    assert.deepEqual(r.events,[[0,4],[3,1],[0,3],[2,4],[0,2],[1,3]]);
    r.edit('AddItems',2);
    assert.deepEqual(r.data,[2,3,4,1,0,0]);
    r.edit('RemoveItems',[2,5,0]);
    assert.deepEqual(r.events.slice(-3),[['removed',5],['removed',2],['removed',0]]);
    assert.deepEqual(r.data,[3,1,0]);
    r.edit('ClearItems');
    assert.equal(r.data.length,0);
    assert.equal(r.run('get_itemsSource'),r.model);
});

test('a fixed-size IList can still move items and a read-only collection rejects setters',()=>{
    const r=rows([7,3,6],{fixed:true});
    r.edit('Move',2,0);
    assert.deepEqual(r.data,[6,7,3]);
    for(const name of ['AddItems','RemoveItem','ClearItems'])
        assert.throws(()=>r.edit(name,1),e=>e.$type==='System.InvalidOperationException');
    const read=rows([8,3],{fixed:true,readOnly:true});
    assert.throws(()=>read.edit('Move',0,1),e=>e.$type==='System.NotSupportedException');
    assert.deepEqual(read.data,[8,3]);
    assert.equal(read.unbox(read.edit('GetItemForIndex',0)),8);
});
