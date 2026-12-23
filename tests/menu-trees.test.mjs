import assert from 'node:assert/strict';
import test from 'node:test';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const M=polyMath(),api='UIElements.',ve=api+'VisualElement',base=api+'BaseVerticalCollectionView';
const list=values=>Array.from(values);
function fixture(){
    const methods=[],events=[];
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,scroll:true,clip:true,
        lists:true,trees:true,columns:true,scrollers:true,collections:true,styleSheets:true,toolkit:{graphic:{mesh:'unit'}},
        xr:{hands:true},aspect:1.6,ortho:1,nodes:[{id:1,name:'Panel',document:{enabled:true,
            layout:{width:480,height:300,root:{rect:[0,0,480,300],children:[]}}}}]},methods);
    const panel=s.map[1].document.panel,root=panel.root;
    const make=fn=>({id:methods.push((s,args)=>fn(...args))-1});
    const create=(type,...args)=>s.call(api+type,'.ctor',null,args);
    const tree=create('TreeView');
    const op=(key,...args)=>s.call(api+'BaseTreeView',key,tree,args,'System.String');
    const view=(name,...args)=>s.call(base,name,tree,args);
    const ctl=op('get_viewController');
    const control=(name,...args)=>s.call(api+'BaseTreeViewController',name,ctl,args);
    const item=(id,text,children=null)=>create('TreeViewItemData`1',id,text,children);
    const on=(key,fn)=>s.call(api+'TreeView','set_'+key,tree,[make(fn)]);
    on('makeItem',()=>create('Label',''));
    on('bindItem',(row,i)=>{
        row.text=op('GetItemDataForIndex',i);
        row.name='row-'+op('GetIdForIndex',i);
        events.push('b'+i);
    });
    on('unbindItem',(z,i)=>events.push('u'+i));
    on('destroyItem',item=>events.push('d'+item.name));
    op('add_itemExpandedChanged',make(data=>events.push((data.isExpanded?'+':'-')+data.id)));
    view('add_selectionChanged',make(items=>events.push('s'+items.join(','))));
    view('set_fixedItemHeight',32);
    tree.style.width=260;tree.style.height=144;
    const branch=item(21,'Settings',[item(230,'Sound'),item(240,'Color')]);
    const nodes=[item(10,'Options',[item(20,'Language'),branch]),item(50,'Play')];
    const tick=()=>s.tick(1/60);
    const attach=()=>{op('SetRootItems',nodes);s.call(ve,'Add',root,[tree]);tick()};
    const row=i=>view('GetRootElementForIndex',i);
    const add=(p,child)=>s.call(ve,'Add',p,[child]);
    function hit(e,held=false,tip=null,slot=2){
        const w=s.world(e.node),normal=M.rotate(w.q,M.v(0,0,1)),origin=M.sub(w.p,M.scale(normal,.4));
        const data={slot,mode:1,x:.5,y:.5,held,strength:+held,ray:[...M.ar(origin),...M.ar(normal)]};
        if(tip!=null){
            data.joints=Array(182).fill(0);data.mask=1<<10;
            data.joints.splice(70,7,w.p.x,w.p.y,w.p.z-tip,0,0,0,1);
        }
        s.spatial.update(data);tick();
    }
    return {s,tree,create,root,tick,op,view,control,nodes,item,events,make,attach,row,add,hit};
}

test('UQueryState resolves current members, predicates, child edges, projection and different roots',()=>{
    const {s,root,make,create,add}=fixture();
    const q=(k,...args)=>s.call(api+'UQueryExtensions','Query',null,[root,...args],api+k);
    const next=(x,k,args=[],type='')=>s.call(x.$type,k,x,args,type);
    const a=create('VisualElement'),b=create('VisualElement');
    const x=create('Label','a'),y=create('Label','b');
    a.name='panel';b.name='child';
    x.classes.add('tag');y.classes.add('tag');
    add(root,a);add(a,x);add(a,b);add(b,y);
    const menu=q('VisualElement','panel'),direct=next(menu,'Children',[null,'tag'],api+'Label');
    const all=next(next(menu,'Descendents',[null,'tag'],api+'Label'),'Build');
    assert.deepEqual(list(next(direct,'ToList')),[x]);
    assert.deepEqual(list(next(all,'ToList')),[x,y]);
    const counter=[];next(all,'ForEach',[make(label=>counter.push(label.text))]);
    assert.deepEqual(counter,['a','b']);
    assert.deepEqual(list(next(all,'ForEach',[make(e=>e.text)],'System.String')),['a','b']);
    const saved=q('Label');
    const where=next(saved,'Where',[make(el=>el.text==='b')]);
    assert.equal(next(where,'First'),y);
    assert.equal(next(saved,'First'),x);
    assert.equal(next(next(next(saved,'Build'),'RebuildOn',[b]),'First'),y);
    y.classes.clear();assert.equal(next(all,'Last'),x);
    s.call(ve,'RemoveFromHierarchy',x,[]);assert.equal(next(all,'First'),null);
    y.classes.add('tag');assert.equal(next(all,'First'),y);
});

test('TreeView keeps descendant ids during collapse, insertion and move',()=>{
    const {op,view,control,nodes,events,item,tick,attach,row}=fixture();
    attach();
    assert.equal(op('GetTreeCount'),6);
    assert.equal(control('GetIndexForId',230),-1);
    assert.deepEqual(list(op('GetRootIds')),[10,50]);
    assert.equal(row(1).branch.item.text,'Play');
    assert.equal(row(2),null);
    op('SetSelectionById',230);tick();
    assert.equal(view('get_selectedIndex'),3);
    assert.equal(view('get_selectedItem'),'Sound');
    assert.equal(control('GetIndentationDepth',230),2);
    op('CollapseItem',10,false,true);tick();
    assert.equal(control('GetIndexForId',230),-1);
    assert.deepEqual(list(view('get_selectedIds')),[230]);
    op('ExpandItem',10,false,true);
    assert.equal(view('get_selectedIndex'),3);
    op('AddItem',item(25,'Shortcuts'),10,0,true);tick();
    assert.equal(view('get_selectedIndex'),4);
    control('Move',230,-1,0,true);tick();
    assert.equal(view('get_selectedIndex'),0);
    assert.equal(control('GetIndentationDepth',230),0);
    assert.equal(control('GetParentId',230),-1);
    assert.deepEqual(list(control('GetChildrenIds',21)),[240]);
    assert.equal(op('TryRemoveItem',21,true),1);
    assert.equal(op('TryRemoveItem',21,true),0);
    assert.equal(control('Exists',240),0);
    assert.equal(view('get_selectedItem'),'Sound');
    assert.equal(row(0).branch.item.text,'Sound');
    assert(events.includes('sSound'));
    assert.equal(nodes.length,2);
});

test('TreeView rejects cycles without altering the live order and only binds visible rows',()=>{
    const {op,view,control,item,tick,attach,row}=fixture();attach();
    op('SetRootItems',[item(0,'Header',Array.from({length:20000},(_,i)=>item(i+1,'Step '+i)))]);
    op('ExpandAll');tick();
    assert.equal(op('GetTreeCount'),20001);
    assert.equal(row(10),null);
    view('ScrollToItemById',19876);tick();
    assert.equal(row(19876).branch.item.text,'Step 19875');
    control('Move',0,42,-1,true);tick();
    assert.equal(control('GetParentId',0),-1);
    assert.equal(op('GetTreeCount'),20001);
    assert.throws(()=>op('SetRootItems',[item(2,'One'),item(2,'Two')]),e=>e.$type==='System.ArgumentException');
    assert.equal(op('GetTreeCount'),20001);
});

test('disclosure responds to a ray and direct poke, with live hover and active selectors',()=>{
    const {tree,op,events,row,tick,attach,hit,s,root}=fixture();attach();
    const button=row(0).branch.toggle;
    assert.equal(button.text,'+');
    const q=s.call(api+'UQueryExtensions','Query',null,[root,'unity-tree-view__item-toggle'],api+'Button');
    const state=name=>s.call(q.$type,name,q,[]);
    const hover=state('Hovered'),active=state('Active');
    const first=builder=>s.call(builder.$type,'First',builder,[]);
    assert.equal(first(hover),null);
    hit(button);tick();assert.equal(first(hover),button);
    hit(button,true);tick();assert.equal(first(active),button);
    hit(button);tick();assert.equal(first(active),null);
    assert.equal(op('IsExpanded',10),1);
    assert.equal(row(1).branch.item.text,'Language');
    assert(events.includes('+10'));
    assert.equal(row(0).branch.toggle.text,'−');
    events.length=0;
    const again=row(0).branch.toggle;
    hit(again,false,.035);hit(again,false,.002);hit(again,false,.035);tick();
    assert.equal(op('IsExpanded',10),0);
    assert.equal(tree.list.visible.size,2);
    assert(events.includes('u2'));
});
function grid(tree=false){
    const fx=fixture(),{s,root,add,create,make,tick,events,item}=fx;
    const kind=tree?'MultiColumnTreeView':'MultiColumnListView',e=create(kind);
    const prop=(target,method,...args)=>s.call(target.$type,method,target,args);
    const view=(method,...args)=>s.call(base,method,e,args);
    const call=(method,...args)=>prop(e,method,...args);
    const cols=call('get_columns');
    const column=(name,width,stretch=0)=>{
        const c=create('Column');
        prop(c,'set_name',name);prop(c,'set_title',name.toUpperCase());
        prop(c,'set_width',create('Length',width,0));
        prop(c,'set_stretchable',stretch);
        prop(cols,'Add',c);
        return c;
    };
    const title=column('title',112,1),score=column('score',90);
    const labels=['Green','Gold','Purple','Red','Blue','Sky','Moon','Kiwi','Stone','Apple','Aqua','Dusk'];
    const scores=[6,14,9,4,18,13,2,3,4,5,0,9];
    prop(score,'set_makeCell',make(()=>create('Label','')));
    prop(score,'set_comparison',make((a,b)=>scores[a]-scores[b]));
    prop(score,'set_bindCell',make((z,i)=>{z.text=String(scores[i]);events.push('bind:'+i)}));
    prop(score,'set_unbindCell',make((z,i)=>events.push('out:'+i)));
    prop(score,'set_destroyCell',make(z=>events.push('destroy:'+z.text)));
    call('set_sortingMode',1);
    call('add_columnSortingChanged',make(()=>events.push('sort')));
    e.style.width=300;e.style.height=168;
    view('set_fixedItemHeight',30);
    const branch=(key,...args)=>s.call(api+'BaseTreeView',key,e,args,'System.String');
    const mount=()=>{
        if(tree){
            branch('SetRootItems',[item(701,'Green',[item(702,'Gold'),item(703,'Purple')]),item(704,'Red')]);
            branch('ExpandAll');
        }else view('set_itemsSource',labels);
        add(root,e);tick();
    };
    const row=i=>view('GetRootElementForIndex',i);
    const pair=i=>Array.from((row(i).branch?.item||row(i)).parts,cell=>cell.item.text);
    const heads=()=>e.list.multi.headers;
    return {...fx,e,prop,view,call,cols,title,score,heads,row,pair,mount,branch};
}

test('MultiColumnListView shows cells in display order and rebinds and destroys them on recycle',()=>{
    const {e,view,heads,cols,prop,score,pair,events,mount,tick}=grid();
    mount();
    assert.deepEqual(pair(1),['Gold','14']);
    assert.equal(heads().length,2);
    assert.equal(heads()[1].button.slot[2],90);
    assert(heads()[0].button.slot[2]>=180);
    view('ScrollToItem',11);tick();
    assert(events.includes('out:0'));
    assert.deepEqual(pair(11),['Dusk','9']);
    prop(cols,'ReorderDisplay',1,0);tick();
    assert.equal(heads()[0].col,score);
    assert.equal(prop(cols,'get_Item',1),score);
    assert.deepEqual(pair(11),['9','Dusk']);
    assert(events.some(name=>name.startsWith('destroy:')));
    prop(score,'set_visible',0);tick();
    assert.deepEqual(pair(11),['Dusk']);
    assert.equal(e.list.multi.headers.length,1);
});

test('MultiColumnListView sorts by a ray click and preserves the selected source id',()=>{
    const {view,call,heads,pair,events,hit,mount,tick}=grid();mount();
    view('set_selectedIndex',1);tick();events.length=0;
    function press(){
        const head=heads()[1].button;
        hit(head);hit(head,true);hit(head);tick();
    }
    press();
    assert.deepEqual(pair(0),['Aqua','0']);
    assert.equal(call('get_sortedColumns')[0].direction,0);
    assert.equal(view('get_selectedItem'),'Gold');
    assert.deepEqual(list(view('get_selectedIds')),[1]);
    assert.equal(view('get_selectedIndex'),10);
    press();
    assert.deepEqual(pair(0),['Blue','18']);
    assert.equal(view('get_selectedIndex'),1);
    assert.deepEqual(pair(4),['Dusk','9']);
    press();
    assert.deepEqual(pair(0),['Green','6']);
    assert.equal(call('get_sortedColumns').length,0);
    assert.equal(events.filter(k=>k==='sort').length,3);
});

test('MultiColumnTreeView sorts siblings while keeping children, selection and expansion with the parent',()=>{
    const {view,call,branch,prop,create,pair,mount,tick}=grid(true);mount();
    branch('SetSelectionById',702);tick();
    prop(call('get_sortColumnDescriptions'),'Add',create('SortColumnDescription','score',0));tick();
    assert.deepEqual(list(view('get_selectedIds')),[702]);
    assert.equal(branch('GetIdForIndex',0),704);
    assert.equal(branch('GetIdForIndex',1),701);
    assert.equal(branch('GetIdForIndex',2),703);
    assert.equal(view('get_selectedIndex'),3);
    assert.equal(branch('IsExpanded',701),1);
    assert.equal(pair(0)[0],'Red');
    assert.equal(pair(1)[0],'Green');
    branch('CollapseItem',701,false,true);tick();
    assert.equal(view('get_selectedIndex'),-1);
    branch('ExpandItem',701,false,true);tick();
    assert.equal(view('get_selectedIndex'),3);
});

test('TreeView rebuilds visible selections and emits the ancestor and selection callbacks in player order',()=>{
    const {op,view,control,nodes,events,make}=fixture();
    view('set_selectionType',2);
    view('add_selectedIndicesChanged',make(rows=>events.push('i:'+rows.join(','))));
    op('SetRootItems',nodes);
    assert.equal(view('get_itemsSource')[0].$type,'Unity.Hierarchy.HierarchyNode');
    assert.deepEqual(list(control('GetAllItemIds',[21])),[230,240,21]);
    assert.equal(control('CanChangeExpandedState',230),1);
    op('ExpandItem',230);
    assert.equal(op('IsExpanded',230),0);
    op('SetSelectionById',230);
    op('CollapseItem',10);
    assert.deepEqual(list(view('get_selectedIds')),[230]);
    assert.deepEqual(list(view('get_selectedIndices')),[]);
    op('ExpandItem',10);
    op('ExpandAll');
    assert.equal(op('IsExpanded',230),1);
    assert.deepEqual(events,['+21','+10','sSound','i:3','s','i:','-10','sSound','i:3','+10','+-1']);
    op('TryRemoveItem',21);
    assert.deepEqual(list(view('get_selectedIds')),[230]);
    assert.equal(view('get_selectedItem'),null);
    op('CollapseAll');
    op('SetSelectionById',999);
    assert.deepEqual(list(view('get_selectedIds')),[-1]);
    assert.deepEqual(list(view('get_selectedIndices')),[-1]);
    assert.deepEqual(events.slice(-7),['s','i:','s','i:','--1','s','i:-1']);
});

test('Switching to custom sorting retains the displayed order until sort descriptors change',()=>{
    const {call,prop,view,events,create,mount}=grid();
    mount();
    const descriptions=call('get_sortColumnDescriptions');
    prop(descriptions,'Add',create('SortColumnDescription','score',1));
    view('RefreshItems');view('SetSelection',0);
    const initial=view('get_selectedItem');
    call('set_sortingMode',2);view('RefreshItems');
    assert.equal(view('GetItemForIndex',0),initial);
    assert.equal(events.filter(e=>e==='sort').length,1);
    prop(descriptions,'Clear');
    call('set_sortingMode',1);view('RefreshItems');
    assert.equal(view('GetItemForIndex',0),'Green');
    assert.equal(events.filter(e=>e==='sort').length,2);
});
