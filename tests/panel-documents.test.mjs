import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const api='UIElements.',settings=api+'PanelSettings',doc=api+'UIDocument',panel=api+'IPanel',el=api+'VisualElement';
function pages(program=[]){
    const assets=['Book','Overlay'].map(name=>({name,type:settings,fields:{}}));
    const nodes=[10,20,30].map((order,i)=>({id:i+1,name:'Page'+i,
        document:{enabled:true,order,settings:{$asset:i===2?1:0},layout:{width:360,height:240,
            root:{name:'Root'+i,rect:[0,0,360,240],children:[
                {type:api+'Button',name:'Title'+i,text:'Page '+i,rect:[6,8,105,36]}
            ]}}}}));
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],aspect:1.5,ortho:1,ui:true,
        toolkit:{graphic:{mesh:'unit'},styleVersion:67},panelViews:true,painter:!!program.length,assets,nodes},program,{});
    const tick=()=>s.tick(1/60);
    const on=type=>(target,name,...args)=>s.call(type,name,target,args);
    const read=on(el),document=on(doc),apiCall=on(panel);
    const at=i=>s.map[i].document;
    const root=i=>document(at(i),'get_rootVisualElement');
    const view=i=>read(root(i),'get_panel');
    const tree=i=>apiCall(view(i),'get_visualTree');
    const same=(x,y,note)=>assert.ok(x===y,note);
    const child=(x,i)=>read(x,'ElementAt',i);
    tick();
    return {s,at,tick,root,view,tree,same,child,read,document,apiCall};
}

test('UIDocuments that share settings share a runtime panel and still own separate trees',()=>{
    const {view,root,tree,same,child,read,at,document}=pages();
    const layer=tree(1);
    same(view(1),view(2),'shared panel');
    same(document(at(2),'get_runtimePanel'),view(1),'runtime panel');
    assert.ok(view(1)!==view(3));
    assert.ok(layer!==root(1));
    same(read(layer,'get_panel'),view(1),'panel root');
    same(read(layer,'get_parent'),null);
    assert.equal(read(layer,'get_hasRootPseudoState'),0);
    assert.equal(read(layer,'Contains',layer),0);
    assert.equal(read(root(1),'get_hasRootPseudoState'),0);
    assert.equal(read(layer,'get_childCount'),2);
    for(const i of [1,2]){
        same(read(root(i),'get_parent'),layer,'document parent');
        same(child(layer,i-1),root(i),'document order');
        assert.equal(read(layer,'IndexOf',root(i)),i-1);
        assert.equal(read(layer,'Contains',child(root(i),0)),1);
        assert.equal(read(root(i),'Contains',layer),0);
    }
    assert.equal(read(layer,'Contains',root(3)),0);
});

test('Runtime panel picks in sorting order and updates after changing document order',()=>{
    const {view,root,tree,same,tick,child,apiCall,document,at}=pages();
    const top=()=>apiCall(view(1),'Pick',{x:36,y:22});
    same(top(),child(root(2),0),'top document is visible from either component');
    document(at(2),'set_sortingOrder',5);
    tick();
    same(child(tree(2),0),root(2),'changed order');
    same(top(),child(root(1),0),'updated picked element');
    const hits=[];
    apiCall(view(1),'PickAll',{x:36,y:22},hits);
    assert.equal(hits.filter(e=>e===child(root(1),0)||e===child(root(2),0)).length,2);
    assert.ok(hits.indexOf(child(root(1),0))<hits.indexOf(child(root(2),0)));
});

test('Disabling a document detaches its old root and re-enabling instantiates a new one',()=>{
    const {s,view,root,tree,same,tick,child,read,at}=pages();
    const old=root(2),leaf=child(old,0),layer=tree(1),peer=root(1);
    s.call('Behaviour','set_enabled',at(2),[0]);
    same(root(2),null,'component has no active root');
    same(read(leaf,'get_panel'),null,'removed subtree');
    same(read(old,'get_parent'),null);
    same(read(leaf,'get_parent'),old,'detached hierarchy remains readable');
    assert.equal(read(layer,'get_childCount'),1);
    tick();
    s.call('Behaviour','set_enabled',at(2),[1]);
    tick();
    assert.ok(root(2)&&root(2)!==old);
    same(root(1),peer,'other document remains active');
    same(view(2),view(1));
    same(tree(1),layer);
    same(read(old,'get_panel'),null);
    same(child(layer,1),root(2));
});

test('Moving a document between panel settings updates both trees without moving its siblings',()=>{
    const {view,tree,root,same,read,at,document,tick}=pages();
    const layer=tree(1),destination=tree(3),peer=root(1);
    document(at(2),'set_panelSettings',document(at(3),'get_panelSettings'));
    tick();
    same(view(2),view(3),'target runtime panel');
    same(root(1),peer);
    same(tree(1),layer);
    same(read(root(2),'get_parent'),destination);
    assert.equal(read(layer,'get_childCount'),1);
    assert.equal(read(destination,'get_childCount'),2);
});

test('Focus follows the controller that owns the element when a document returns',()=>{
    const {view,root,same,read,at,child,document,tick,apiCall}=pages();
    const a=apiCall(view(1),'get_focusController');
    const b=apiCall(view(3),'get_focusController');
    const swap=i=>{document(at(2),'set_panelSettings',document(at(i),'get_panelSettings'));tick()};
    const leaf=child(root(2),0),other=child(root(1),0);
    read(leaf,'Focus');
    same(a.focusedElement,leaf,'original focus');
    swap(3);
    same(a.focusedElement,null,'former controller excludes elements on a different panel');
    same(b.focusedElement,null,'the new focus controller has no focus');
    swap(1);
    same(a.focusedElement,leaf,'same controller restores the selection');
    swap(3);
    read(other,'Focus');
    swap(1);
    same(a.focusedElement,other,'an explicit focus change takes precedence');
});

test('input layout defers user painting until presentation and uses only the last geometry',()=>{
    const seen=[];
    const {s,tick,root,child,view,read,apiCall}=pages([(s,[ctx])=>{
        const item=s.call(api+'MeshGenerationContext','get_visualElement',ctx,[]);
        seen.push(s.call(el,'get_contentRect',item,[]).width);
    }]);
    const e=child(root(1),0);
    const dirty=()=>apiCall(view(2),'get_isDirty');
    tick();
    assert.equal(dirty(),0);
    read(e,'set_generateVisualContent',{id:0,args:1});
    for(const n of [72,86,111]){
        s.call(api+'IStyle','set_width',e.style,[n]);
        s.toolkit.refresh();
        assert.equal(read(e,'IsMarkedForRepaint'),1);
        assert.equal(dirty(),1);
    }
    assert.deepEqual(seen,[]);
    tick();
    assert.deepEqual(seen,[111]);
    assert.equal(dirty(),0);
    read(e,'MarkDirtyRepaint');
    s.toolkit.refresh();
    assert.deepEqual(seen,[111]);
    read(e,'RemoveFromHierarchy');
    tick();
    assert.deepEqual(seen,[111]);
    assert.equal(read(e,'get_panel'),null);
});
test('a size change during presentation leaves the shared panel version dirty for one frame',()=>{
    const {s,root,view,child,document,at,apiCall}=pages();
    const dirty=()=>apiCall(view(1),'get_isDirty');
    s.toolkit.refresh(true);
    assert.equal(dirty(),0);
    const e=child(root(1),0);
    s.call(api+'IStyle','set_width',e.style,[150]);
    s.toolkit.refresh(true);
    assert.equal(dirty(),1);
    s.toolkit.refresh(true);
    assert.equal(dirty(),0);
    document(at(2),'set_sortingOrder',-1);
    s.toolkit.refresh(true);
    assert.equal(dirty(),1);
    s.toolkit.refresh(true);
    assert.equal(dirty(),0);
});
