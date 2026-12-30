import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const api='UIElements.',M=polyMath();
function scene(theme=false){
    const table=[],child={name:'Sheet',rect:[0,0,208,312]};
    const view=(name,rect,children)=>({name,type:api+'ScrollView',rect,children,scroll:theme?{}:{mouseWheelScrollSize:15,inlineWheel:true}});
    const content=view('Outer',[22,24,306,213],[view('Inner',[10,10,250,116],[child]),{rect:[0,126,207,515]}]);
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],styleSheets:theme,ui:true,scroll:true,scrollers:true,
        toolkit:{graphic:{mesh:'unit'}},aspect:1.6,ortho:1,xr:{hands:true},
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{width:480,height:300,
            root:{rect:[0,0,480,300],children:[content]}}}}]},table);
    const outer=s.map[1].document.panel.root.children[0],inner=outer.children[0],leaf=inner.children[0];
    const fn=f=>({id:table.push((r,a)=>f(a[0]))-1});
    const call=(e,key,...args)=>s.call(api+'ScrollView',key,e,args);
    const offset=e=>call(e,'get_scrollOffset').y;
    const set=(e,y)=>call(e,'set_scrollOffset',M.v2(0,y));
    const top=e=>e.scrolling.bars[1].high;
    const tick=(count=1)=>{for(let i=0;i<count;i++)s.tick(.01)};
    tick(2);
    function wheel(y,x=0,modifiers=0){
        const evt=s.toolkit.input.emit(leaf,'Wheel',{delta:M.v(x,y),modifiers},true);
        tick();return evt;
    }
    function on(e,callback,trickle=false){
        s.call(api+'CallbackEventHandler','RegisterCallback',e,[fn(callback),+trickle],api+'WheelEvent',api+'EventCallback`1');
    }
    const pin=s.project(inner.node,M.v(),false);
    const w=s.world(inner.node),normal=M.rotate(w.q,M.v(0,0,1));
    function move(dy,held=true){
        const pt=M.add(pin,M.rotate(w.q,M.v(0,dy*w.s.y,0)));
        const origin=M.sub(pt,M.scale(normal,.4));
        s.spatial.update({slot:2,mode:1,x:.5,y:.5,held,strength:+held,ray:[...M.ar(origin),...M.ar(normal)]});
        tick();
    }
    return {s,outer,inner,leaf,call,offset,set,top,tick,wheel,on,move};
}

test('Nested Wheel controls consume at the first movable viewport and forward at a clamped edge',()=>{
    const {inner,outer,offset,set,top,call,tick,wheel,on}=scene();
    const seen=[];
    on(outer,()=>seen.push('outer'));
    on(inner,()=>seen.push('inner'));
    assert.equal(call(inner,'get_nestedInteractionKind'),0);
    assert.ok(wheel(1).stopped);
    assert.deepEqual(seen,['inner']);
    assert.equal(offset(inner),15);
    assert.equal(offset(outer),0);
    set(inner,top(inner));tick();
    wheel(2);
    assert.deepEqual(seen,['inner','inner','outer']);
    assert.equal(offset(outer),30);
    call(inner,'set_nestedInteractionKind',1);
    wheel(1);
    assert.deepEqual(seen,['inner','inner','outer','inner']);
    assert.equal(offset(outer),30);
    call(inner,'set_nestedInteractionKind',2);
    wheel(1);
    assert.equal(offset(outer),45);
    wheel(-1);
    assert.equal(offset(inner),top(inner)-15);
});

test('Children can stop a wheel event before an ancestor moves, and zoom modifiers bypass scrolling',()=>{
    const {inner,outer,leaf,offset,wheel,on}=scene();
    wheel(1,0,2);
    assert.equal(offset(inner),0);assert.equal(offset(outer),0);
    on(leaf,e=>{e.stopped=true});
    assert.ok(wheel(2).stopped);
    assert.equal(offset(inner),0);assert.equal(offset(outer),0);
});

test('Wheel actions use the reserved modifier for the player profile and inherit theme metrics',()=>{
    for(const mac of [false,true]){
        const {s,inner,call,offset,wheel,tick}=scene(true);
        s.doc.host={platform:mac?1:39};
        const doc=s.map[1].document;
        doc.settings={themeStyleSheet:{
            rules:[{parts:[[0,':root']],index:0,specificity:256}],
            declarations:[{$vars:{'--unity-metrics-single_line-height':[[3,31,1]]}}]
        }};
        s.call(api+'VisualElement','AddToClassList',doc.panel.root,['once']);
        tick();
        call(inner,'set_mouseWheelScrollSize',18); // no inline change
        wheel(1,0,mac?8:2);
        assert.equal(offset(inner),0);
        wheel(1,0,mac?2:8);
        assert.equal(offset(inner),31);
        call(inner,'set_mouseWheelScrollSize',11);
        wheel(.5);
        assert.equal(offset(inner),36.5);
        call(inner,'set_mouseWheelScrollSize',18);
        wheel(1);
        assert.equal(offset(inner),54.5);
    }
});

test('Tracked drags honor inversion, the first-drag threshold and release capture',()=>{
    for(const mode of [0,1]){
        const {call,inner,outer,set,offset,move,tick}=scene();
        call(inner,'set_scrollDecelerationRate',0);
        call(inner,'set_touchScrollDirection',mode);
        set(inner,82);tick();
        move(0,false);move(0);move(5);
        assert.equal(offset(inner),82);
        move(22);
        assert.ok(Math.abs(offset(inner)-(mode?60:104))<.01,'drag '+offset(inner));
        move(22,false);tick(5);
        assert.ok(Math.abs(offset(inner)-(mode?60:104))<.01);
        assert.equal(offset(outer),0);
        assert.equal(inner.node.scroll.pointer,null);
    }
});

test('Elastic spring is scheduled at the requested interval and returns to the nearest edge',()=>{
    const {inner,call,offset,set,tick}=scene();
    assert.equal(call(inner,'get_elasticAnimationIntervalMs'),16);
    call(inner,'set_touchScrollBehavior',1);
    call(inner,'set_elasticAnimationIntervalMs',80);
    set(inner,-20);tick(2);
    assert.equal(offset(inner),-20);
    tick(8);
    assert.ok(offset(inner)>-20&&offset(inner)<0);
    tick(150);assert.equal(offset(inner),0);
    call(inner,'set_elasticAnimationIntervalMs',9);
    assert.equal(call(inner,'get_elasticAnimationIntervalMs'),9);
});
test('Forwarding transfers only new travel, and release clears capture at every level',()=>{
    for(const mode of [0,1,2]){
        const {call,inner,outer,move,set,offset,top,tick}=scene();
        for(const view of [inner,outer])call(view,'set_scrollDecelerationRate',0);
        call(inner,'set_nestedInteractionKind',mode);
        set(inner,top(inner)-10);tick();
        move(0,false);move(0);move(18);move(35);move(35,false);tick();
        assert.equal(offset(inner),top(inner));
        assert.ok(Math.abs(offset(outer)-(mode===2?17:0))<.001);
        assert.equal(inner.node.scroll.pointer,null);
        assert.equal(outer.node.scroll.pointer??null,null); // A stationary parent never captures.
    }
});

test('A hand drag can start at a clamped boundary when the parent has room',()=>{
    const {call,inner,outer,set,offset,move,top,tick}=scene();
    call(outer,'set_scrollDecelerationRate',0);
    set(inner,top(inner));tick();
    move(0,false);move(0);move(24);move(27);move(28);move(28,false);tick();
    assert.equal(offset(inner),top(inner));
    assert.ok(Math.abs(offset(outer)-28)<.001);
});
