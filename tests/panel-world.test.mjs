import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const M=polyMath(),ui='UIElements.',space=ui+'WorldSpaceInput';
const {v,q,add,sub,rotate,scale}=M;
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,`${a} != ${b}`);

function lab(){
    const table=[];
    function panel(id,z){
        return {id,name:'Board '+id,p:[0,0,z],layer:5,document:{
            enabled:true,settings:{$asset:0},space:{mode:1,width:400,height:200,pixels:1000,autoCollider:true},
            layout:{width:400,height:200,root:{name:'Root',rect:[0,0,400,200],children:[
                {name:'Left',type:ui+'Button',rect:[40,40,120,120]},
                {name:'Right',type:ui+'Button',rect:[240,40,120,120]}
            ]}}}};
    }
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,panelPointers:true,
        toolkit:{graphic:{mesh:'unit'}},xr:{hands:true},aspect:1.6,ortho:1,
        assets:[{name:'Settings',type:ui+'PanelSettings',fields:{colliderUpdateMode:0,renderMode:1}}],
        nodes:[panel(1,1),panel(2,2),{id:3,name:'Routing',
            panelConfiguration:{active:true,enabled:true,layers:-1,range:4,redirection:1}},
            {id:4,name:'Wall',p:[0,0,.4],layer:7,shapes:[{kind:'BoxCollider',size:[.5,.4,.02],enabled:false}]}]},table);
    const tick=()=>s.tick(1/30);
    tick();
    const [front,back]=[s.map[1].document,s.map[2].document];
    const [left,right]=front.root.children;
    const cfg=s.call(ui+'PanelInputConfiguration','get_current',null,[]);
    const api=(name,args,first=ui+'IPanelComponent',second='')=>s.call(space,name,null,args,null,first,second);
    const ray=x=>({origin:v(x,0,0),direction:v(0,0,1)});
    const route=(key,value)=>s.call(cfg.$type,'set_'+key,cfg,[value]);
    const input=(i,x,type=1,data={})=>{
        const evt={$struct:true,$type:'InputForUI.PointerEvent',pointerIndex:i,worldPosition:ray(x).origin,
            worldOrientation:q(),maxDistance:10,button:1,type,...data};
        s.call(evt.$type,'set_eventSource',evt,[6]);
        const msg=s.call('InputForUI.Event','From',null,[s.ref({evt},'evt')]);
        s.call('InputForUI.EventProvider','Dispatch',null,[s.ref({msg},'msg')]);
        return s.call(ui+'PointerDeviceState','GetTrackedState',null,[23+i,false]);
    };
    const subscribe=(e,type,cb,trickle=false)=>s.call(ui+'CallbackEventHandler','RegisterCallback',e,[
        {id:table.push((r,args)=>cb(...args))-1,args:1},+trickle],ui+type+'Event',ui+'EventCallback`1');
    return {s,front,back,left,right,cfg,ray,input,route,tick,api,subscribe};
}

test('world picks use the selected document, element-local pixels and the actual transformed plane',()=>{
    const {s,front,left,right,ray,api,tick}=lab(),out={value:null},byRef=s.ref(out,'value');
    const hits=[right];
    assert.equal(api('Pick3D',[front,ray(-.1)]),left);
    api('PickAll3D',[front,ray(-.1),hits]);
    assert.deepEqual(hits.map(e=>e.name),['Left','Root']);
    assert.equal(api('Pick3D',[front,ray(.1),byRef],undefined,'Single'),right);
    close(out.value,1);
    assert.equal(api('Pick3D',[front,ray(.3),byRef],undefined,'Single'),null);
    assert.equal(out.value,Infinity);
    assert.equal(api('Pick3D',[front,ray(0),byRef],undefined,'PickResult'),1);
    assert.equal(out.value.pickedElement,front.root);
    assert.equal(api('Pick3D',[front,ray(.3),byRef],undefined,'PickResult'),0);
    assert.equal(out.value.panelComponent,null);
    assert.equal(api('PickElement3D',[left,ray(.1),byRef,false]),0);
    assert.equal(api('PickElement3D',[left,ray(.1),byRef,true]),1);
    close(out.value.localPoint.x,260);
    assert.equal(api('Pick3D',[left,{origin:v(40,40,-10),direction:v(0,0,1)},hits],ui+'VisualElement'),left);
    assert.equal(api('Pick3D',[front.panel,{origin:v(300,100,-2),direction:v(0,0,1)},hits],ui+'IPanel'),right);
    s.turn(front.$node,M.axisAngle(39,v(0,1,0)));
    front.$node.s=v(.7,1.3,1.2);tick();
    const point=s.world(left.node).p,direction=rotate(s.world(front.$node).q,v(0,0,1));
    const r={origin:sub(point,scale(direction,1.25)),direction};
    assert.equal(api('Pick3D',[front,r,byRef],undefined,'PickResult'),1);
    const h=out.value;
    assert.equal(h.pickedElement,left);close(h.distance,1.25);
    close(h.localPoint.x,60);close(h.localPoint.y,60);
    close(M.len(sub(h.point,point)),0);
    assert.equal(api('Pick3D',[front,{...r,direction:scale(direction,-1)}]),null);
});

test('tracked pointers keep distinct panel captures, release over their owner and cancel without a click',()=>{
    const {s,left,right,input,subscribe}=lab();
    const clicks=[0,0],down=[],up=[];
    for(const [i,e] of [left,right].entries()){
        s.call(ui+'Button','add_clicked',e,[{$nativeDelegate:()=>clicks[i]++}]);
        subscribe(e,'PointerDown',x=>down.push([i,x.pointerId]),true);
        subscribe(e,'PointerDown',()=>assert.fail('native Clickable consumes the press'));
        subscribe(e,'PointerUp',x=>up.push([i,x.pointerId]));
    }
    assert.equal(input(0,-.1).hit.element,left);
    assert.equal(input(7,.1).hit.element,right);
    assert.equal(input(8,0),null);
    input(0,-.1,3);input(7,.1,3);
    assert.deepEqual(down,[[0,23],[1,30]]);
    input(7,.1,4);input(0,.1);input(0,.1,4);
    assert.deepEqual(clicks,[0,1]);
    assert.ok(up.some(([n,id])=>n===1&&id===30));
    input(0,-.1,3);input(0,-.1,6);input(0,-.1,4);
    assert.deepEqual(clicks,[0,1]);
    input(0,-.1,3);input(0,-.1,4);input(0,-.1,4);
    assert.deepEqual(clicks,[1,1]);
    s.ui.reset();
    assert.equal(s.panelSpace.states.size,0);
    assert.equal(s.panelSpace.pointers.size,0);
});

test('tracked panel routing respects layer, range, relayout, foreground colliders and settings changes',()=>{
    const {s,front,back,ray,input,route,tick,api}=lab();
    const hit=()=>input(0,.1).hit.panelComponent;
    assert.equal(hit(),front);
    route('maxInteractionDistance',.7);assert.equal(hit(),null);
    route('maxInteractionDistance',2.4);assert.equal(hit(),front);
    route('interactionLayers',1);assert.equal(hit(),null);
    route('interactionLayers',-1);// Tracked rays are already world-space and do not need a screen raycaster.
    route('processWorldSpaceInput',false);assert.equal(hit(),front);
    route('processWorldSpaceInput',true);assert.equal(hit(),front);
    const wall=s.map[4].shapes[0].component;
    s.call('Collider','set_enabled',wall,[1]);tick();
    const h=api('PickDocument3D',[ray(.1),5,-1]);
    assert.equal(h.collider,wall);close(h.distance,.39);assert.equal(hit(),null);
    route('interactionLayers',1<<5);assert.equal(hit(),front);
    s.call('Behaviour','set_enabled',front,[0]);tick();
    assert.equal(hit(),back);
    const settings=back.settings;
    const update=(k,value)=>s.call(ui+'PanelSettings','set_'+k,settings,[value]);
    update('colliderUpdateMode',1);tick();assert.equal(hit(),null);
    update('colliderUpdateMode',2);update('colliderIsTrigger',true);tick();
    assert.equal(hit(),back);assert.equal(back.panel.collider.shape.trigger,true);
    assert.equal(back.$node.shapes.length,1);
    s.move(back.$node,add(back.$node.p,v(1,0,0)));tick();assert.equal(hit(),null);
});
