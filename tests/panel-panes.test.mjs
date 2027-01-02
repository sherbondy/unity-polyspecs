import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const api='UIElements.',M=polyMath();

function setup(children=[]){
    const table=[];
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,panelPanes:true,host:{},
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
    const split=(e,key,...args)=>call('TwoPaneSplitView',key,e,...args);
    const help=(e,key,...args)=>call('HelpBox',key,e,...args);
    tick();
    return {s,root,ve,create,call,fn,tick,add,hit,split,help};
}

test('split view keeps its content public and respects the flexible pane minimum during a resize',()=>{
    const {root,create,ve,split,tick,add,call}=setup();
    const view=add(root,create('TwoPaneSplitView',1,126,0));
    Object.assign(view.style,{width:380,height:172});
    const left=add(view,create('VisualElement')),right=add(view,create('VisualElement'));
    left.style.minWidth=150;
    right.style.minWidth=72;
    tick();
    assert.equal(ve(view,'get_childCount'),2);
    assert.equal(call('VisualElement+Hierarchy','get_childCount',ve(view,'get_hierarchy')),2);
    assert.equal(ve(view,'ElementAt',0),left);
    assert.equal(split(view,'get_contentContainer'),left.parent);
    assert.equal(split(view,'get_fixedPane'),right);
    assert.equal(split(view,'get_flexedPane'),left);
    assert.equal(left.bounds.width,254);
    assert.equal(right.bounds.width,126);
    split(view,'set_fixedPaneInitialDimension',320);tick();
    assert.equal(right.bounds.width,230);
    assert.equal(split(view,'get_fixedPaneInitialDimension'),320);
    split(view,'set_fixedPaneIndex',0);
    split(view,'set_orientation',1);
    split(view,'set_fixedPaneInitialDimension',55);tick();
    assert.equal(left.bounds.height,55);
    assert.equal(right.bounds.height,117);
    assert.equal(view.classes.has('unity-two-pane-split-view--vertical'),true);
    assert.equal(view.classes.has('unity-two-pane-split-view--horizontal'),false);
    split(view,'CollapseChild',0);tick();
    assert.equal(right.bounds.height,172);
    assert.equal(left.style.display,1);
    split(view,'UnCollapse');tick();
    assert.equal(left.bounds.height,55);
    assert.equal(right.bounds.height,117);
    ve(right,'RemoveFromHierarchy');tick();
    assert.equal(split(view,'get_fixedPane'),null);
    const other=add(view,create('VisualElement'));
    tick();
    assert.equal(split(view,'get_flexedPane'),other);
    assert.equal(other.bounds.height,117);
});

test('split with pending collapse, reversed margins and a projected pointer retains its grip until release',()=>{
    const {root,create,split,tick,add,hit}=setup();
    const view=add(root,create('TwoPaneSplitView',1,100,0));
    split(view,'CollapseChild',1);
    Object.assign(view.style,{width:400,height:120});
    const a=add(view,create('VisualElement')),b=add(view,create('VisualElement'));
    a.style.minWidth=70;b.style.minWidth=50;
    b.style.marginLeft=10;
    tick();
    assert.equal(a.bounds.width,400);
    assert.equal(b.style.display,1);
    split(view,'UnCollapse');tick();
    assert.equal(a.bounds.width,290);
    assert.equal(b.bounds.width,100);
    const grip=view.split.grip;
    assert.equal(grip.bounds.width,10);
    hit(grip,false);hit(grip,true);
    assert.ok(view.split.drag);
    hit(a,true);
    assert.ok(b.bounds.width>190);
    hit(a,false);
    assert.equal(view.split.drag,null);
    assert.equal(split(view,'get_fixedPaneInitialDimension'),100);
    const end=b.bounds.width;
    hit(a,false);
    assert.equal(b.bounds.width,end);
});

test('HelpBox updates severity, action, and a link without duplicating generated controls',()=>{
    const {root,create,help,tick,add,hit,fn,s}=setup();
    const e=add(root,create('HelpBox','Open the hatch',2));
    Object.assign(e.style,{width:420,height:92});
    const h=e.help;
    const opened=[];
    s.adapter.links={take:()=>[],open:href=>opened.push(href)};
    assert.equal(help(e,'get_text'),'Open the hatch');
    assert.equal(h.icon.classes.has('unity-help-box__icon--warning'),true);
    help(e,'set_messageType',3);
    assert.equal(h.icon.classes.has('unity-help-box__icon--warning'),false);
    assert.equal(h.icon.classes.has('unity-help-box__icon--error'),true);
    help(e,'set_messageType',0);
    assert.equal(h.icon.parent,null);
    help(e,'set_text','Try again');help(e,'set_linkHref','https://example.test/guide');
    help(e,'set_linkText','Read more');
    let taps=0;
    const callback=fn(()=>taps++);
    help(e,'add_onButtonClicked',callback);
    assert.equal(h.button.text,'Action Button');
    const original=h.button;
    help(e,'set_buttonText','Retry');
    tick();
    assert.equal(h.button,original);assert.equal(h.label.text,'Try again');
    assert.equal(h.bottom.children.length,2);
    assert.equal(h.link.node.label.text,'Read more');
    assert.equal(h.link.text,'<a href=https://example.test/guide>Read more</a>');
    hit(h.button,false);hit(h.button,true);hit(h.button,false);
    assert.equal(taps,1);
    help(e,'remove_onButtonClicked',callback);
    hit(h.button,true);hit(h.button,false);
    assert.equal(taps,1);
    hit(h.link,false);hit(h.link,true);hit(h.link,false);
    assert.deepEqual(opened,['https://example.test/guide']);
    help(e,'set_buttonText','');help(e,'set_linkHref','');
    assert.equal(h.link.text,'Read more');
    help(e,'set_linkText','');tick();
    assert.equal(h.bottom.children.length,0);
    assert.equal(h.top.bounds.height,92);
});

test('authored panes and nested help restore through the same tree as runtime controls',()=>{
    const {root,ve,split,help,hit,tick,fn}=setup([{type:api+'TwoPaneSplitView',fixedPaneIndex:0,
        fixedPaneInitialDimension:180,orientation:0,rect:[0,0,440,108],children:[
            {type:api+'HelpBox',text:'Battery',messageType:1,buttonText:'Check'},
            {type:api+'VisualElement'}]}]);
    const e=ve(root,'ElementAt',0),warning=split(e,'get_fixedPane');
    assert.equal(ve(warning,'get_childCount'),2);
    assert.equal(warning.bounds.width,180);
    assert.equal(help(warning,'get_messageType'),1);
    assert.equal(help(warning,'get_buttonText'),'Check');
    let clicks=0;
    help(warning,'add_onButtonClicked',fn(()=>clicks++));
    tick();
    const b=warning.help.button;
    hit(b,false);hit(b,true);hit(b,false);
    assert.equal(clicks,1);
});

test('the split anchor reserves theme space once and clears it when collapsed',()=>{
    for(const orientation of [0,1]){
        const {root,create,split,tick,add}=setup();
        root.panel.defaults={$divider:[2,3]};
        const view=add(root,create('TwoPaneSplitView',1,72,orientation));
        Object.assign(view.style,{width:224,height:208});
        const a=add(view,create('VisualElement')),b=add(view,create('VisualElement'));
        const length=orientation?'height':'width',delta=orientation?'y':'x';
        tick();
        const free=view.bounds[length]-72;
        assert.equal(a.bounds[length],free-(orientation?3:2));
        assert.equal(b.bounds[delta]-view.bounds[delta],free);
        assert.equal(b.bounds[length],72);
        split(view,'CollapseChild',1);tick();
        assert.equal(a.bounds[length],view.bounds[length]);
        split(view,'UnCollapse');tick();
        assert.equal(a.bounds[length],free);
    }
});
