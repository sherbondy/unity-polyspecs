import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const M=polyMath(),api='UIElements.',view=api+'BaseVerticalCollectionView',type=api+'ListView';
function example(count=40,opts={}){
    const methods=[],events=[];
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,scroll:true,clip:true,
        lists:true,scrollers:true,collections:true,toolkit:{graphic:{mesh:'unit'}},xr:{hands:true},aspect:1.6,ortho:1,
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{width:480,height:300,
            root:{rect:[0,0,480,300],children:[]}}}}]},methods);
    const panel=s.map[1].document.panel,root=panel.root;
    const cities=Array.from({length:count},(_,i)=>'P'+i);
    const make=fn=>({id:methods.push((s,args)=>fn(...args))-1});
    const fill=make((z,i)=>{
        s.call(api+'TextElement','set_text',z,[cities[i]]);
        opts.bind?.(z,i,s);
        events.push('b'+i);
    });
    const list=s.call(type,'.ctor',null,[cities,32,make(()=>{
        events.push('+');return s.call(api+'Label','.ctor',null,[]);
    }),fill]);
    const run=(name,...args)=>s.call(view,name,list,args);
    s.call(type,'set_unbindItem',list,[make((z,i)=>events.push('u'+i))]);
    s.call(type,'set_destroyItem',list,[make(z=>events.push('-'))]);
    run('add_selectionChanged',make(r=>events.push('v'+r.join(','))));
    run('add_selectedIndicesChanged',make(r=>events.push('s'+r.join(','))));
    run('add_itemsChosen',make(r=>events.push('c'+r.join(','))));
    list.style.width=260;list.style.height=144;
    if(opts.dynamic)run('set_virtualizationMethod',1);
    s.call(api+'VisualElement','Add',root,[list]);
    const tick=()=>s.tick(1/60);
    const row=i=>run('GetRootElementForIndex',i);
    const snapshot=()=>{tick();return events.splice(0).join(' ')};
    function hit(e,held=false,tip=null){
        const w=s.world(e.node),normal=M.rotate(w.q,M.v(0,0,1)),origin=M.sub(w.p,M.scale(normal,.4));
        const data={slot:2,mode:1,x:.5,y:.5,held,strength:+held,ray:[...M.ar(origin),...M.ar(normal)]};
        if(tip!=null){
            data.joints=Array(182).fill(0);data.mask=1<<10;
            data.joints.splice(70,7,w.p.x,w.p.y,w.p.z-tip,0,0,0,1);
        }
        s.spatial.update(data);tick();
    }
    tick();
    return {s,root,panel,cities,events,run,hit,row,tick,list,make,snapshot};
}
test('ListView mirrors Unity selection order, viewport recycling and targeted refresh',()=>{
    const {cities,run,row,list,snapshot}=example();
    assert.equal(run('get_selectionType'),1);
    assert.equal(run('get_contentContainer'),null);
    assert.equal(run('get_fixedItemHeight'),32);
    assert.equal(run('get_selectedIndex'),-1);
    assert.equal(run('get_selectedItem'),null);
    assert.equal(snapshot(),'+ b0 + b1 + b2 + b3 + b4 + b5');
    const first=row(0),last=row(5);
    assert.equal(row(6),null);
    assert.equal(last.text,'P5');
    run('RefreshItems');
    assert.equal(snapshot(),'u0 b0 u1 b1 u2 b2 u3 b3 u4 b4 u5 b5');
    run('set_selectedIndex',2);run('set_selectedIndex',2);
    assert.equal(snapshot(),'vP2 s2');
    run('set_selectionType',2);run('SetSelection',[3,5,1,3]);
    assert.equal(snapshot(),'vP3,P5,P1 s3,5,1');
    run('AddToSelection',6);run('RemoveFromSelection',5);
    assert.equal(snapshot(),'vP3,P5,P1,P6 s3,5,1,6 vP3,P1,P6 s3,1,6');
    run('SetSelectionWithoutNotify',[1,4]);
    assert.equal(snapshot(),'');
    assert.deepEqual(Array.from(run('get_selectedItems')),['P1','P4']);
    run('set_selectionType',1);run('ClearSelection');
    assert.equal(snapshot(),'vP1 s1 v s');
    run('ScrollToItem',22);
    assert.equal(snapshot(),'u0 b19 u1 b20 u2 b21 u3 b22 u4 b23 u5 b24');
    assert.equal(row(19),first);assert.equal(row(24),last);
    assert.equal(row(0),null);
    assert.equal(list.body.p.y,624);
    cities[22]='Delta';run('RefreshItem',22);
    assert.equal(snapshot(),'u22 b22');
    assert.equal(row(22).text,'Delta');
    assert.equal(row(22).bounds.y-list.body.p.y,80);
    run('Rebuild');
    assert.equal(snapshot(),'u19 u20 u21 u22 u23 u24 - - - - - - + b19 + b20 + b21 + b22 + b23 + b24');
    assert.notEqual(row(19),first);
});
test('single taps, second activations, poke and motion cancel stay with the bound item',()=>{
    const {list,hit,run,row,snapshot,s}=example();
    snapshot();
    hit(row(1));hit(row(1),true);hit(row(1));
    assert.equal(snapshot(),'vP1 s1');
    hit(row(1),true);hit(row(1));
    assert.equal(snapshot(),'cP1');
    hit(row(3),false,.035);hit(row(3),false,.002);hit(row(3),false,.035);
    assert.equal(snapshot(),'vP3 s3');
    hit(row(2));hit(row(2),true);
    run('ScrollToItem',22);snapshot();
    hit(row(21));
    assert.equal(run('get_selectedIndex'),3);
    run('set_selectionType',0);
    hit(row(21));hit(row(21),true);hit(row(21));
    assert.equal(snapshot(),'v s');
    assert.equal(s.ui.slots[2].capture,null);
    assert.equal(list.children.length,6);
});
test('large fixed menus keep a bounded pool, support IList and release rows on detach',()=>{
    const {list,run,s,row,root,cities,tick}=example(50000);
    const live=()=>s.nodes.filter(n=>!n.dead).length,initial=live();
    const controller=run('get_viewController');
    const control=(name,...args)=>s.call(api+'CollectionViewController',name,controller,args);
    assert.equal(control('GetItemsCount'),50000);
    assert.equal(control('GetItemForId',110),'P110');
    assert.equal(s.call('System.Collections.IList','Add',cities,['Last']),50000);
    run('RefreshItems');run('set_showBorder',1);
    for(let i=36;i<50000;i+=617){run('ScrollToItemById',i);tick();assert.equal(row(i).text,'P'+i)}
    assert.equal(live(),initial+4);
    run('ScrollToItem',-1);tick();
    assert.equal(row(50000).text,'Last');
    assert.equal(list.body.p.y,50001*32-144);
    s.call(api+'VisualElement','RemoveFromHierarchy',list,[]);tick();
    assert.equal(list.list.visible.size,0);
    assert.equal(list.list.edges,null);
    assert.equal(list.children.length,0);
    s.call(api+'VisualElement','Add',root,[list]);tick();
    assert.equal(row(0).text,'P0');
    assert.equal(live(),initial+4);
});
test('dynamic height measures bound rows, refreshes changed heights and never allocates hidden rows',()=>{
    const {run,row,tick,list}=example(22,{dynamic:true,bind:(z,i)=>z.style.height=i%2?48:20});
    tick();
    assert.equal(row(0).bounds.height,20);
    assert.equal(row(1).bounds.y,20);
    assert.equal(row(4).bounds.y,136);
    assert.equal(row(4).bounds.height,20);
    assert.equal(row(7),null);
    run('ScrollToItem',16);tick();tick();
    assert.equal(row(16).bounds.height,20);
    assert.ok(list.children.length<10);
    run('set_itemsSource',[]);tick();
    assert.equal(list.list.visible.size,0);
    assert.equal(list.children.filter(x=>x.row).length,0);
    assert.equal(list.children.length,1);
    assert.equal(list.children[0].text,'List is empty');
    assert.equal(list.body.p.y,0);
});


test('ListView shares displacement, event order, ray and poke with its vertical scroller',()=>{
    const {s,root,tick,list,hit,make,row,run}=example(24);
    const call=(obj,name,...args)=>s.call(obj.$type,name,obj,args);
    const find=(obj,kind,name=null)=>s.toolkit.call(api+'UQueryExtensions','Q',null,[obj,name,null],api+kind);
    const scroll=find(root,'ScrollView'),bar=call(scroll,'get_verticalScroller');
    assert.equal(find(scroll,'Slider','unity-slider').ownerBar.bar.slider.kind,'Slider');
    assert.equal(bar,find(list,'Button','unity-high-button').ownerBar.bar.owner.scrolling.bars[1]);
    const page=()=>s.call(api+'BaseSlider`1','get_pageSize',call(bar,'get_slider'),[]);
    const pos=()=>call(scroll,'get_scrollOffset').y;
    const changes=[];
    call(bar,'add_valueChanged',make(y=>changes.push([y,pos()])));
    assert.equal(call(bar,'get_highValue'),624);
    assert.equal(call(bar,'get_direction'),1);
    assert.equal(call(scroll,'get_contentViewport').bounds.width,236);
    assert.equal(row(0).bounds.width,236);
    assert.equal(page(),.9*96*144/768);
    call(scroll,'set_verticalPageSize',48);tick();
    assert.equal(page(),48);
    call(bar,'ScrollPageDown',2);assert.equal(pos(),96);tick();
    assert.equal(row(3).text,'P3');
    const lower=call(bar,'get_lowButton'),upper=call(bar,'get_highButton');
    hit(lower);hit(lower,true);hit(lower);
    assert.equal(pos(),48);
    hit(upper,false,.035);hit(upper,false,.002);hit(upper,false,.035);
    assert.equal(pos(),96);
    assert.deepEqual(changes,[[96,96],[48,48],[96,96]]);
    assert.equal(run('get_selectedIndex'),-1);
    const thumb=call(bar,'get_slider');
    hit(thumb);hit(thumb,true);hit(thumb);
    assert.ok(Math.abs(pos()-312)<.01);
    assert.equal(run('get_selectedIndex'),-1);
    run('ScrollToItem',-1);tick();
    assert.equal(call(bar,'get_value'),624);
    assert.equal(pos(),624);
    assert.equal(s.call(api+'VisualElement','get_worldBound',lower,[]).y,0);
    call(scroll,'set_verticalScrollerVisibility',2);tick();
    assert.equal(row(23).bounds.width,260);
    assert.equal(s.active(bar.node),false);
    call(scroll,'set_verticalScrollerVisibility',0);
    run('set_itemsSource',['North']);tick();
    assert.equal(pos(),0);
    assert.equal(s.active(bar.node),false);
    call(scroll,'set_verticalScrollerVisibility',1);tick();
    assert.equal(s.active(bar.node),true);
    assert.equal(thumb.node.control.interactable,false);
});

test('two-axis view clips to the content viewport and accounts for both rails',()=>{
    const {s,root,tick,make}=example(0);
    const item=(kind,...args)=>s.call(api+kind,'.ctor',null,args);
    const add=(parent,child)=>s.call(api+'VisualElement','Add',parent,[child]);
    const call=(obj,name,...args)=>s.call(obj.$type,name,obj,args);
    const scroll=item('ScrollView',2),child=item('Button');
    Object.assign(scroll.style,{width:280,height:156,left:0,top:0,position:1});
    Object.assign(child.style,{width:530,height:315});
    add(scroll,child);add(root,scroll);tick();
    const x=call(scroll,'get_horizontalScroller'),y=call(scroll,'get_verticalScroller');
    const vp=call(scroll,'get_contentViewport');
    assert.equal(vp.bounds.width,256);
    assert.equal(vp.bounds.height,132);
    assert.equal(call(x,'get_highValue'),274);
    assert.equal(call(y,'get_highValue'),183);
    const trace=[];
    for(const z of [x,y])call(z,'add_valueChanged',make(v=>{
        const p=call(scroll,'get_scrollOffset');trace.push([v,p.x,p.y]);
    }));
    call(scroll,'set_scrollOffset',M.v2(55,72));
    call(scroll,'set_scrollOffset',M.v2(1000,2000));tick();
    assert.deepEqual(trace,[[55,55,0],[72,55,72],[274,274,72],[183,274,183]]);
    assert.equal(scroll.body.p.x,-274);
    assert.equal(scroll.body.p.y,183);
    call(scroll,'set_verticalScrollerVisibility',2);tick();
    assert.equal(vp.bounds.width,280);
    assert.equal(scroll.body.p.x,-250);
    call(scroll,'set_touchScrollBehavior',0);
    call(scroll,'set_scrollDecelerationRate',0);
    call(scroll,'set_mouseWheelScrollSize',26);
    call(scroll,'set_scrollOffset',M.v2(-50,-50));tick();
    assert.equal(scroll.node.scroll.inertia,false);
    assert.equal(scroll.node.scroll.scrollSensitivity,26);
    assert.equal(scroll.body.p.y,-50);
    call(scroll,'set_touchScrollBehavior',1);
    for(let i=0;i<60;i++)tick();
    assert.equal(scroll.body.p.y,0);
    assert.equal(call(y,'get_value'),0);
});

test('standalone Scroller supports reversed endpoints, limits and detachable callbacks',()=>{
    const {s,root,tick,make}=example(0);
    const changed=[],fn=make(v=>changed.push(v)),name=api+'Scroller';
    const bar=s.call(name,'.ctor',null,[80,10,fn,1]);
    const call=(method,...args)=>s.call(name,method,bar,args);
    assert.equal(call('get_value'),10);
    call('set_value',30);call('ScrollPageDown');call('ScrollPageUp',2);
    assert.equal(call('get_value'),50);
    assert.deepEqual(changed,[]);
    Object.assign(bar.style,{width:24,height:152});
    s.call(api+'VisualElement','Add',root,[bar]);tick();
    call('set_value',25);call('ScrollPageUp');call('ScrollPageDown',2);tick();
    assert.deepEqual(changed,[25,45,10]);
    call('remove_valueChanged',fn);call('set_value',500);
    assert.equal(call('get_value'),80);
    assert.deepEqual(changed,[25,45,10]);
    call('Adjust',1);tick();
    assert.equal(call('get_slider').node.control.interactable,false);
    call('Adjust',.5);call('set_direction',0);
    Object.assign(bar.style,{width:200,height:24});
    tick();
    assert.equal(call('get_slider').node.control.direction,1);
    assert.equal(call('get_slider').knob.rect[2],76);
});
