import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath} from '../tools/runtime.mjs';

const reference=JSON.parse(readFileSync('Validation/Fixtures/toolkit/reference.json'));
const M=polyMath();
function scene(){
    const app=play('../Validation/Fixtures/toolkit');
    const s=app.state,probe=app.script('ToolkitProbe');
    const by=name=>s.nodes.find(n=>n.name===name);
    function send(name,held=false,offset=0,tip=null){
        const node=by(name),w=s.world(node),p=M.add(w.p,M.v(offset*node.rect[2]*w.s.x,0,0));
        const origin=M.vec(s.doc.origin),ray=M.ar(origin).concat(M.ar(M.sub(p,origin)));
        const event={slot:2,x:.5,y:.5,ray,held};
        if(tip!==null){
            event.joints=Array(182).fill(0);
            event.joints.splice(70,7,p.x,p.y,p.z-tip,0,0,0,1);
            event.mask=1<<10;
        }
        s.spatial.update(event);
        app.tick();
    }
    app.tick(2);return {app,s,probe,by,send};
}
test('A UXML panel retains measured Unity geometry, numeric field changes and callbacks',()=>{
    const {app,probe,by,send}=scene();
    assert.equal(by('Report'),undefined);
    send('Depth',true,.25);send('Depth',false,.25);
    send('Cast');send('Cast',true);send('Cast');
    assert.equal(probe.enters,1);
    assert.equal(probe.transitions,0);
    app.tick(5);
    const alpha=by('Badge').parts[0].color.a;
    assert(alpha>.12&&alpha<1);
    app.tick(11);
    assert.equal(probe.scheduled,1);
    assert.equal(probe.transitions,1);
    const names={meter:'Depth',dive:'Cast',status:'Status',report:'Report'};
    for(const [key,ref] of Object.entries(reference)){
        if(!names[key])assert.equal(probe[key],ref,key);
        else{
            const r=by(names[key]).element.bounds;
            assert.deepEqual([r.x,r.y,r.width,r.height],ref,key);
        }
    }
    assert.equal(by('Status').label.text,'Dive 1');
    send('Reset',true);send('Reset');
    app.tick(14);
    assert.equal(probe.changes,1);
    assert.equal(probe.transitions,2);
    assert.equal(by('Depth').control.value,3);
    assert.equal(by('Status').label.text,'Tide pool');
});
test('A single fingertip can hover, press, hold and withdraw on Toolkit without a pinch',()=>{
    const {s,send,by,probe,app}=scene();
    send('Cast',false,0,.020);
    assert.equal(s.ui.slots[2].hover,by('Cast').control);
    assert.equal(probe.dives,0);
    send('Cast',false,0,.004);
    assert.equal(s.ui.slots[2].capture,by('Cast').control);
    app.tick(8);assert.equal(probe.dives,0);
    send('Cast',false,0,.021);
    assert.equal(probe.dives,1);
    assert(s.active(by('Report')));
    send('Cast',false,0,.004);s.spatial.update({slot:2,cancel:true});app.tick();
    assert.equal(probe.dives,1);
});
test('Cloned visual trees keep separate children, styles and callbacks and release all generated nodes',()=>{
    const {s,by,app}=scene();
    const document=by('Tide pool').document,root=document.root,n=s.nodes.length;
    const fn=(className,key,obj,...args)=>s.call('UIElements.'+className,key,obj,args);
    const child=fn('VisualTreeAsset','Instantiate',document.asset);
    const action=fn('UQueryExtensions','Q',null,child,'Cast');
    assert.notEqual(action,by('Cast').element);
    fn('Button','set_text',action,'Copy');
    fn('VisualElement','Add',root,child);app.tick();
    assert(s.nodes.length>n);
    assert.equal(action.node.label.text,'Copy');
    assert.equal(by('Cast').label.text,'Dive in');
    fn('VisualElement','RemoveFromHierarchy',child);app.tick();
    assert.equal(s.nodes.length,n);
    assert.equal(action.panel,null);
});

test('Runtime ScrollView clips offscreen controls and shares ray drag and inertia with ScrollRect',()=>{
    const {s,by,app,send}=scene();
    const root=by('Tide pool').document.root;
    const fn=(className,key,obj,...args)=>s.call('UIElements.'+className,key,obj,args);
    const view=fn('ScrollView','.ctor',null,1);
    Object.assign(view.style,{width:240,height:62,left:324,top:8,position:1});
    fn('VisualElement','Add',root,view);
    for(let i=0;i<6;i++){
        const button=fn('Button','.ctor',null);
        button.name='Tab '+i;
        Object.assign(button.style,{width:90,height:62});
        fn('VisualElement','Add',view,button);
    }
    app.tick(2);
    assert.equal(view.body.rect[2],540);
    send('Tab 3');
    assert.notEqual(s.ui.slots[2].hover,by('Tab 3').control);
    send('Tab 1');
    assert.equal(s.ui.slots[2].hover,by('Tab 1').control);
    send('Tab 1',true);
    send('Tab 1',true,-.9);
    send('Tab 1',false,-.9);
    const get=()=>fn('ScrollView','get_scrollOffset',view);
    assert.ok(get().x>30,'drag offset '+get().x);
    app.tick(80);
    fn('ScrollView','ScrollTo',view,view.children[5]);app.tick();
    assert.ok(Math.abs(get().x-300)<.001);
    send('Tab 5');
    assert.equal(s.ui.slots[2].hover,by('Tab 5').control);
    fn('ScrollView','set_scrollOffset',view,M.v2(0,0));app.tick();
    assert.ok(Math.abs(get().x)<.01);
    assert.equal(fn('VisualElement','get_worldBound',view.children[0]).x,324);
});

test('Runtime templates replace measured slots, wrap in columns and use individual atlas regions',()=>{
    const {app,s,by}=scene(),root=by('Tide pool').document.root;
    const fn=(type,key,receiver,...args)=>s.call('UIElements.'+type,key,receiver,args);
    const panel=fn('VisualElement','.ctor',null);
    panel.raw={rect:[0,0,140,110],wrap:1,alignItems:2,justify:1,grow:1,self:2,children:[{}]};
    Object.assign(panel.style,{position:1,left:20,top:30});
    fn('VisualElement','Add',root,panel);
    const source={layout:{root:{rect:[0,0,70,45]}}};
    const icons=[];
    for(let i=0;i<4;i++){
        const icon=fn('VisualTreeAsset','Instantiate',source);
        icon.raw={...icon.raw,rect:[0,0,70,45]};
        icon.style.backgroundImage={sprite:{$type:'Sprite',texture:'atlas',quad:'icon-'+i}};
        fn('VisualElement','Add',panel,icon);
        icons.push(icon);
    }
    app.tick();
    assert.deepEqual(icons.map(e=>[e.bounds.x,e.bounds.y,e.node.parts[0].mesh]),[
        [20,40,'icon-0'],[20,85,'icon-1'],[90,40,'icon-2'],[90,85,'icon-3']
    ]);
    assert.equal(panel.bounds.width,140);
    fn('VisualElement','Clear',panel);
    const img=fn('Image','.ctor',null);
    img.raw={rect:[0,0,140,0],margin:[0,0,0,14]};
    fn('VisualElement','Add',panel,img);
    fn('Image','set_image',img,{$type:'RenderTexture',id:'camera',width:256,height:256});
    app.tick();
    assert.equal(img.bounds.height,96);
    assert.equal(img.node.parts[0].texture,'camera');
    assert.deepEqual(Array.from(img.node.rect),[-48,-48,96,96]);
});
