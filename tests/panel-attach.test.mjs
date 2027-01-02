import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const ui='UIElements.',doc=ui+'UIDocument',el=ui+'VisualElement';
function board(id,parent=0,order=0){
    const name='Screen'+id,root={name,rect:[0,0,320,180],children:[
        {type:ui+'Label',text:name,name:'Caption',rect:[0,0,72,20]},
    ]};
    return {id,parent,name,document:{enabled:true,order,settings:{$asset:id===2?1:0},
        layout:{width:320,height:180,root}}};
}
function scene(nodes){
    const code=[],s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,
        toolkit:{graphic:{mesh:'unit'},styleVersion:67},aspect:1.6,ortho:1,styleSheets:true,
        assets:[0,1].map(i=>({$type:ui+'PanelSettings',sortingOrder:i})),nodes},code);
    const tick=()=>s.tick(1/60);
    const d=id=>s.map[id].document;
    const run=(c,m,...args)=>s.call(doc,m,c,args);
    const ve=(e,m,...args)=>s.call(el,m,e,args);
    const parent=(a,b)=>s.call('Transform','SetParent',s.map[a].components.Transform,
        [s.map[b]?.components.Transform??null,false]);
    const fn=f=>({id:code.push((_,a)=>f(...a))-1});
    tick();
    return {s,d,run,tick,ve,parent,fn};
}
test('nested documents share a panel but keep their own roots, assets and sorting order',()=>{
    const {d,run,ve,tick}=scene([board(1),board(2,1,7),board(3,1,4),board(4,3)]);
    const [main,a,b,nested]=[1,2,3,4].map(d);
    assert.ok(run(a,'get_parentUI')===main);
    assert.ok(a.root.parent===main.root);
    assert.ok(run(nested,'get_parentUI')===b);
    assert.ok(nested.root.parent===b.root);
    assert.ok(run(b,'get_panelSettings')===run(a,'get_panelSettings'));
    assert.ok(run(b,'get_runtimePanel')===run(main,'get_runtimePanel'));
    assert.ok(ve(a.root,'get_panel')===ve(nested.root,'get_panel'));
    assert.deepEqual(main.root.children.map(x=>x.name),['Caption','Screen3','Screen2']);
    assert.equal(run(main,'get_runtimePanel').layers.length,1);
    assert.equal(a.panel.draw,null);
    assert.ok(nested.root.children[0].node);
    assert.ok(run(null,'FindUIDocument',nested.root.children[0])===nested);
    assert.ok(run(null,'FindUIDocument',a.root)===a);
    assert.equal(run(null,'FindUIDocument',null),null);
    run(a,'set_sortingOrder',-1);
    run(a,'set_position',1);
    tick();
    assert.equal(a.root.style.position,1);
    assert.equal(run(a,'get_position'),1);
    assert.deepEqual(main.root.children.map(x=>x.name),['Caption','Screen2','Screen3']);
    assert.equal(run(a,'get_generateAccessibilityHierarchy'),1);
    run(a,'set_generateAccessibilityHierarchy',false);
    assert.equal(run(a,'get_generateAccessibilityHierarchy'),0);
});

test('moving an ancestor migrates a nested UI tree across panels without cloning gameplay elements',()=>{
    const {d,s,parent,tick,run}=scene([board(1),board(2),{id:3,name:'Carrier',parent:1},board(4,3),board(5,4)]);
    const [one,two,child,deep]=[1,2,4,5].map(d);
    const old=child.root,photo=deep.root.children[0];
    assert.ok(child.parentUI===one);
    parent(3,2);
    assert.ok(run(child,'get_parentUI')===two);
    tick();
    assert.ok(old===child.root&&old.parent===two.root);
    assert.ok(deep.root.panel===two.panel&&photo===deep.root.children[0]);
    assert.ok(run(child,'get_panelSettings')===two.settings);
    assert.equal(one.root.children.length,1);
    parent(3,0);
    tick();
    assert.equal(run(child,'get_parentUI'),null);
    assert.ok(child.panel.draw&&old===child.root);
    assert.ok(photo.node&&photo.panel===child.panel);
    parent(4,1);tick();
    assert.equal(child.panel.draw,null);
    assert.ok(photo.node&&photo.panel===one.panel);
    assert.equal(two.root.children.length,1);
    s.call('Behaviour','set_enabled',one,[false]);tick();
    assert.equal(one.root,null);
    assert.equal(old.parent,null);
    s.call('Behaviour','set_enabled',one,[true]);tick();
    assert.ok(child.root===old&&old.parent===one.root);
    assert.ok(photo.node&&photo.panel===one.panel);
});

test('replacing a parent asset keeps nested controls live and removes stale lookup routes',()=>{
    const {d,run,tick}=scene([board(1),board(2,1)]);
    const one=d(1),two=d(2),original=one.root,button=two.root.children[0];
    const asset={$type:ui+'VisualTreeAsset',layout:{width:350,height:190,root:{name:'Fresh',children:[
        {name:'Welcome'},{name:'World'}]}}};
    run(one,'set_visualTreeAsset',asset);tick();
    assert.equal(run(null,'FindUIDocument',original),null);
    assert.equal(one.root.name,'Fresh');
    assert.equal(one.root.children.length,3);
    assert.ok(run(null,'FindUIDocument',button)===two);
    assert.ok(button.node&&button.panel===one.panel&&two.root.parent===one.root);
});

test('bounding-box and layout pivots move world panels and colliders together without drift',()=>{
    const a=board(1);
    a.document.space={pixels:100,mode:1,width:320,height:180,autoCollider:true,pivot:0};
    a.document.pivotReferenceSize=0;
    a.document.layout.root.children=[{name:'Tag',rect:[300,40,120,40],position:1}];
    const {tick,d,run}=scene([a]);
    const doc=d(1),p=doc.panel;
    assert.equal(run(doc,'get_pivotReferenceSize'),0);
    const near=(a,b)=>assert.ok(Math.abs(a-b)<.00001,`${a} vs ${b}`);
    near(p.draw.p.x,-.5);
    near(p.collider.shape.center.x,0);
    for(let i=0;i<5;i++){p.dirty=true;tick()}
    near(p.draw.p.x,-.5);
    run(doc,'set_pivotReferenceSize',1);tick();
    near(p.draw.p.x,0);
    near(p.collider.shape.center.x,.5);
    run(doc,'set_pivot',3);run(doc,'set_pivotReferenceSize',0);tick();
    near(p.draw.p.x,-2.6);
    near(p.collider.shape.center.x,-2.1);
    near(p.collider.shape.size.x,4.2);
});
test('AddComponent, parent removal and component destruction preserve a live child and unrelated components',()=>{
    const {d,s,run,tick}=scene([{id:1,name:'Outer'},{id:2,parent:1,name:'Child'}]);
    const go=id=>s.map[id].components.GameObject;
    const add=id=>s.call('GameObject','AddComponent',go(id),[],doc);
    const child=add(2);
    const asset={$type:ui+'VisualTreeAsset',layout:{width:350,height:190,
        root:{name:'Fresh',children:[{name:'Status'}]}}};
    run(child,'set_visualTreeAsset',asset);tick();
    assert.equal(run(child,'get_parentUI'),null);
    const root=child.root,button=root.children[0];
    const main=add(1);tick();
    assert.ok(d(1)===main&&root.parent===main.root);
    assert.ok(run(child,'get_parentUI')===main);
    assert.ok(button.node&&button.panel===main.panel);
    s.call('Object','DestroyImmediate',null,[main]);tick();
    assert.ok(main.$dead&&!go(1).$dead);
    assert.equal(run(child,'get_parentUI'),null);
    assert.ok(button.panel===child.panel&&button.node&&!button.node.dead);
    const outer=add(1);tick();
    assert.ok(outer!==main&&run(child,'get_parentUI')===outer);
    s.call('Object','Destroy',null,[child]);tick();tick();
    assert.equal(outer.root.children.length,0);
    assert.ok(!go(2).$dead&&child.$dead);
    assert.equal(s.call('GameObject','GetComponent',go(2),[],doc),null);
});

test('one PanelSettings can move between an overlay and a world panel without losing controls or colliders',()=>{
    const {d,run,s,tick}=scene([board(1),board(2,1)]);
    const c=d(1),p=c.panel,x=c.settings;
    const mode=k=>s.call(ui+'PanelSettings','set_renderMode',x,[k]);
    const old=c.root.children[0],nested=d(2).root;
    x.pixelsPerUnit=240;x.colliderUpdateMode=0;
    const first=p.draw;
    mode(1);tick();
    assert.ok(first.dead);
    assert.equal(p.draw.parent,1);
    assert.ok(!p.display&&!!p.collider);
    assert.ok(old.node&&!old.node.dead);
    assert.ok(nested.parent===c.root&&nested.panel===p);
    run(c,'set_worldSpaceSize',{x:480,y:240});tick();
    assert.equal(p.collider.shape.size.x,2);
    const col=p.collider;
    mode(0);tick();
    assert.ok(col.$dead&&p.collider===null);
    assert.ok(p.display.layers.includes(p));
    assert.ok(old.node&&!old.node.dead);
    assert.ok(nested.parent===c.root&&nested.panel===p);
    assert.equal(run(c,'get_worldSpaceSize').x,480);
    mode(1);tick();
    assert.equal(p.collider.shape.size.x,2);
    assert.ok(col!==p.collider&&p.collider.$enabled);
});

test('reparenting a carrier resets child root sizing and preserves the disabled document identity',()=>{
    const {d,s,parent,tick,run}=scene([board(1),board(2),{id:3,name:'Carrier',parent:1},board(4,3),board(5,1),board(6,4)]);
    const [branch,sibling,leaf]=[4,5,6].map(d);
    const button=leaf.root.children[0];
    for(const c of [branch,leaf,sibling]){
        Object.assign(c.root.style,{width:180,height:82,marginTop:5});
    }
    run(branch,'set_sortingOrder',7);
    tick();
    assert.equal(branch.root.style.width,180);
    parent(3,2);tick();
    for(const c of [branch,leaf,sibling]){
        assert.equal(c.root.style.width,undefined);
        assert.equal(c.root.style.height,undefined);
        assert.equal(c.root.style.marginTop,5);
    }
    s.call('Behaviour','set_enabled',leaf,[false]);tick();
    assert.equal(leaf.root,null);
    assert.ok(run(null,'FindUIDocument',button)===leaf);
});

test('IPanel.visualTree paints and picks controls above documents across ordering and host changes',()=>{
    const {s,d,ve,tick,run}=scene([board(1),board(3,0,2)]);
    const panel=ve(d(1).root,'get_panel');
    const op=(key,...args)=>s.call(ui+'IPanel',key,panel,args);
    const tree=op('get_visualTree');
    const popup=s.call(el,'.ctor',null,[]);
    Object.assign(popup.style,{position:1,width:100,height:32,top:4,left:8});
    ve(tree,'Add',popup);tick();
    const verify=()=>{
        assert.deepEqual({...popup.bounds},{x:8,y:4,width:100,height:32});
        assert.ok(ve(popup,'get_panel')===panel);
        assert.ok(ve(popup,'get_parent')===tree);
        assert.ok(op('Pick',{x:17,y:12})===popup);
        const all=[];
        op('PickAll',{x:17,y:12},all);
        assert.ok(all[0]===popup);
        assert.ok(all.some(item=>item.name==='Caption'));
        assert.equal(all.filter(item=>item===popup).length,1);
        assert.ok(popup.node&&s.active(popup.node));
    };
    verify();
    run(d(1),'set_sortingOrder',4);tick();
    verify();
    s.call('Behaviour','set_enabled',d(1),[false]);tick();
    verify();
    ve(popup,'RemoveFromHierarchy');tick();
    assert.ok(op('Pick',{x:17,y:12})!==popup);
    assert.equal(ve(popup,'get_panel'),null);
});
