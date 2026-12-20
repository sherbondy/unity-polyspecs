import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const ui='UIElements.',view=ui+'BaseVerticalCollectionView',list=ui+'BaseListView',control=ui+'BaseListViewController';
const type='System.Collections.Generic.List`1<System.Int32>',M=polyMath();
function panel(options={},n=5){
    const calls=[],events=[];
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,scroll:true,clip:true,
        lists:true,scrollers:true,collections:true,keyboard:true,editFields:true,valueContracts:true,
        types:{$elements:{[type]:['System.Int32',1],'System.Int32[]':['System.Int32',1]}},
        toolkit:{graphic:{mesh:'unit'}},xr:{hands:true},aspect:1.6,ortho:1,
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{width:480,height:300,
            root:{rect:[0,0,480,300],children:[{type:ui+'ListView',rect:[20,40,420,200],list:{
                fixedItemHeight:24,...options}}]}}}}]},calls);
    const root=s.map[1].document.panel.root,x=root.children[0],l=x.list;
    const run=(k,...args)=>s.call(list,k,x,args);
    const edit=(k,...args)=>s.call(control,k,l.controller,args);
    const show=(k,...args)=>s.call(view,k,x,args);
    const bind=fn=>({id:calls.push((_,a)=>fn(...a))-1});
    const tick=()=>s.tick(1/60);
    const data=s.boxes.list(type);
    for(let i=0;i<n;i++)data.push(i+1);
    show('set_itemsSource',data);
    function tap(z){
        const w=s.world(z.node),normal=M.rotate(w.q,M.v(0,0,1)),origin=M.sub(w.p,M.scale(normal,.4));
        for(const held of [false,true,false]){
            s.spatial.update({slot:2,mode:1,x:.5,y:.5,held,strength:+held,ray:[...M.ar(origin),...M.ar(normal)]});
            tick();
        }
    }
    const label=(name,height)=>bind(()=>{
        events.push(name);
        const el=s.call(ui+'Label','.ctor',null,[name]);
        s.call(ui+'IStyle','set_height',el.style,[height]);
        return el;
    });
    tick();return {s,x,l,run,edit,show,bind,tick,label,events,data,tap};
}
test('Header and footer stay outside the row pool and reduce the masked viewport',()=>{
    const {s,x,l,run,show,label,tick,events}=panel({},1000);
    run('set_makeHeader',label('Top',32));run('set_makeFooter',label('Bottom',28));tick();
    assert.deepEqual(events,['Top','Bottom']);
    assert.equal(l.height,140);
    assert.equal(l.head.bounds.y,40);
    assert.equal(l.foot.bounds.y,212);
    assert.equal(l.visible.get(0).bounds.y,72);
    assert.equal(x.scrolling.viewport.bounds.y,72);
    const before=s.world(l.head.node).p.y,ilk=s.world(l.foot.node).p.y;
    show('ScrollToItem',580);tick();tick();
    assert(l.visible.has(580)&&l.visible.size<=8);
    assert.equal(s.world(l.head.node).p.y,before);
    assert.equal(s.world(l.foot.node).p.y,ilk);
    show('Rebuild');tick();
    assert.deepEqual(events,['Top','Bottom']);
    const old=l.head;
    run('set_makeHeader',null);tick();assert.equal(old.panel,null);
    assert.equal(l.height,172);
    run('set_makeFooter',null);tick();assert.equal(l.height,200);
});
test('Empty factories are recreated only on entering an empty state or replacing the factory',()=>{
    const {run,l,edit,tick,events,label}=panel({},0);
    assert.equal(l.none.text,'List is empty');
    run('set_makeNoneElement',label('Nothing',24));tick();tick();
    assert.equal(l.none.text,'Nothing');
    const old=l.none;
    edit('AddItems',2);assert.equal(old.panel,null);assert.equal(l.none,null);tick();
    edit('RemoveItems',[1,0]);assert.equal(l.none.text,'Nothing');tick();
    assert.deepEqual(events,['Nothing','Nothing']);
    assert.notEqual(l.none,old);
    run('set_makeNoneElement',null);tick();
    assert.equal(l.none.text,'List is empty');assert.equal(l.visible.size,0);
});
test('Typed controller mutates list aliases, boxes selections and preserves event order',()=>{
    const {run,edit,show,tick,events,data,bind}=panel();
    run('add_itemsAdded',bind(ids=>events.push('added '+ids+'@'+data.length)));
    run('add_itemsRemoved',bind(ids=>events.push('removed '+ids+'@'+data.length)));
    edit('add_itemsSourceSizeChanged',bind(()=>events.push('size '+data.length)));
    edit('AddItems',2);assert.deepEqual([...data],[1,2,3,4,5,0,0]);
    assert.equal(show('get_itemsSource'),data);
    edit('Move',1,4);assert.deepEqual([...data],[1,3,4,5,2,0,0]);
    show('set_selectedIndex',2);assert.equal(show('get_selectedItem').value,4);
    const ix=[4,2,3];edit('RemoveItems',ix);
    assert.deepEqual(ix,[2,3,4]);
    assert.deepEqual([...data],[1,3,0,0]);
    assert.deepEqual(events,['added 5,6@7','size 7','removed 2,3,4@7','size 4']);
    assert.throws(()=>edit('RemoveItem',6));
    assert.equal(data.length,4);
    edit('ClearItems');tick();
    assert.equal(data.length,0);
    assert.deepEqual(events.slice(-2),['removed 0,1,2@0','size 0']);
});
test('A fixed array keeps its element contract when its replacement is empty',()=>{
    const {s,edit,show,tick,l}=panel();
    const old=s.boxes.tag([7,8],'System.Int32[]');
    show('set_itemsSource',old);edit('AddItems',2);tick();
    assert.deepEqual(old,[7,8]);
    assert.equal(s.boxes.name(l.itemsSource),'System.Int32[]');
    assert.deepEqual([...l.itemsSource],[7,8,0,0]);
    edit('RemoveItems',[0,1,2,3]);tick();
    assert.equal(s.boxes.name(l.itemsSource),'System.Int32[]');
    edit('AddItems',1);assert.deepEqual([...l.itemsSource],[0]);
    assert.throws(()=>edit('ClearItems'));
    assert.equal(l.itemsSource.length,1);
});
test('Footer buttons edit and select through the shared ray path and respect delegates',()=>{
    const {run,show,l,tick,tap,data,bind,events}=panel({showAddRemoveFooter:true});
    assert.equal(l.foot.bounds.height,24);
    tap(l.plus);assert.equal(data.length,6);assert.equal(show('get_selectedIndex'),5);
    tap(l.minus);assert.equal(data.length,5);assert.equal(show('get_selectedIndex'),-1);
    run('set_allowRemove',0);tick();tap(l.minus);
    assert.equal(data.length,5);
    run('set_onAdd',bind(()=>events.push('add')));tap(l.plus);
    run('set_overridingAddButtonBehavior',bind((owner,btn)=>events.push(btn.name)));
    tap(l.plus);
    assert.deepEqual(events,['add','unity-list-view__add-button']);
    assert.equal(data.length,5);
});
test('Collapsing a built-in header hides its footer, releases rows and restores the same data',()=>{
    const {run,l,tick,tap,data}=panel({showFoldoutHeader:true,showAddRemoveFooter:true},28);
    run('set_headerTitle','Tracks');tick();assert(l.toggle.text.includes('Tracks'));
    assert.equal(l.size.value,'28');
    tap(l.toggle);assert.equal(l.visible.size,0);assert.equal(l.height,0);assert.equal(l.foot.node.on,false);
    tap(l.toggle);assert(l.visible.size);assert.equal(l.height,152);assert.equal(l.foot.node.on,true);
    assert.equal(data.length,28);
});
