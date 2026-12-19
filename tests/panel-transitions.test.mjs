import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';
import {readFileSync} from 'node:fs';
import {verifyTransition} from '../tools/transition-evidence.mjs';

test('Unity and the signed transition trial agree on all style reads and lifecycle events',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/transition.json'));
    assert.equal(verifyTransition(proof),0);
    assert(proof.packageBytes>0&&proof.packageBytes<=25_000_000);
    const payload=Buffer.from(proof.comparison.simulator,'base64');
    payload.writeFloatLE(4,14*4); // End in place of cancellation
    proof.comparison.simulator=payload.toString('base64');
    assert.throws(()=>verifyTransition(proof));
});

const api='UIElements.';
function panel(transition={keys:['all'],times:[2],delays:[],easing:['Linear']}){
    const table=[];
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,
        toolkit:{graphic:{mesh:'unit'}},aspect:1.6,ortho:1,
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{width:480,height:300,
            root:{rect:[0,0,480,300],children:[
                {name:'Card',type:api+'VisualElement',rect:[70,25,300,230],opacity:0,transition}
            ]}}}}]},table);
    const root=s.map[1].document.root,card=root.children[0],events=[];
    const call=(type,method,target,...args)=>s.call(api+type,method,target,args);
    function on(type,fn,element=card){
        const handler={id:table.push((_,args)=>fn(...args))-1,args:1};
        s.call(api+'CallbackEventHandler','RegisterCallback',element,[handler,0],
            api+'Transition'+type+'Event',api+'EventCallback`1');
    }
    for(const type of ['Run','Start','Cancel','End'])on(type,event=>{
        const names=call('TransitionEventBase`1','get_stylePropertyNames',event);
        assert(call('StylePropertyNameCollection','Contains',names,names[0]));
        events.push([type,names[0],call('ITransitionEvent','get_elapsedTime',event)]);
    });
    const set=(key,value)=>call('IStyle','set_'+key,card.style,value);
    const get=(key='opacity')=>call('IStyle','get_'+key,card.style).value;
    const resolved=(key='opacity')=>call('IResolvedStyle','get_'+key,card.resolved);
    return {s,root,card,call,events,on,set,get,resolved,tick:(dt=1/60)=>s.tick(dt)};
}

test('The first computed style never posts a spurious transition after a startup hitch',()=>{
    for(const steps of [[2.2],[0,2.2],[1/60,2.2],[.02,.02,.02]]){
        const {set,get,resolved,events,tick}=panel();
        tick(1/60);
        set('opacity',1);
        assert.equal(get(),1);
        assert.equal(resolved(),1);
        for(const step of steps)tick(step);
        assert.deepEqual(events,[]);
        set('opacity',0);
        assert.equal(get(),0);
        assert.equal(resolved(),1);
        tick(1);
        assert.equal(resolved(),.5);
        set('opacity',0);
        tick(1.05);
        assert.equal(resolved(),0);
        assert.deepEqual(events,[['Run','opacity',0],['Start','opacity',0],['End','opacity',2]]);
    }
});

test('Reversing a transition shortens the return and never dispatches a stale end',()=>{
    const {set,get,resolved,events,tick,s}=panel();
    s.time.timeScale=0;
    tick();tick();
    set('opacity',1);
    tick(.5);
    assert.equal(resolved(),.25);
    set('opacity',0);
    assert.equal(get(),0);
    tick(.25);
    assert.equal(resolved(),.125);
    tick(.25);tick(2);
    assert.deepEqual(events,[['Run','opacity',0],['Start','opacity',0],['Cancel','opacity',.5],
        ['Run','opacity',0],['Start','opacity',0],['End','opacity',.5]]);
});

test('Delay, negative delay, wrapping lists, and clearing inline styles use the resolved value',()=>{
    const {set,get,resolved,events,tick,call}=panel();
    tick();tick();
    const time=ms=>call('TimeValue','Milliseconds',null,ms);
    set('transitionProperty',['all','opacity','width']);
    set('transitionDuration',[time(250),time(500)]);
    set('transitionDelay',[time(125),time(-125)]);
    assert.equal(get('transitionDuration')[1].unit,1);
    set('opacity',1);set('width',200);
    tick(0);
    assert.equal(resolved(),.25);
    assert.equal(resolved('width'),300);
    tick(.25);
    assert.equal(resolved(),.75);
    assert.equal(resolved('width'),250);
    tick(.125);
    assert.deepEqual(events,[['Run','opacity',.125],['Run','width',0],['Start','opacity',.125],
        ['Start','width',0],['End','opacity',.5],['End','width',.25]]);
    set('opacity',{$style:true,keyword:1});
    tick(.375);
    assert.equal(resolved(),0);
});

test('Interrupted delays, element detach and End callbacks never complete orphaned transitions',()=>{
    const {set,resolved,events,tick,call,on,card,root}=panel({keys:['opacity'],times:[.4],delays:[.25],easing:['Linear']});
    tick();tick();
    set('opacity',1);tick(.1);set('opacity',0);tick(.6);
    assert.deepEqual(events,[['Run','opacity',0],['Cancel','opacity',0]]);
    events.length=0;
    on('End',()=>{if(resolved()===1)set('opacity',0)});
    set('opacity',1);tick(.7);tick(.4);
    assert(resolved()>0&&resolved()<1);
    call('VisualElement','RemoveFromHierarchy',card);
    tick(1);
    assert.deepEqual(events.map(e=>e[0]),['Run','Start','End','Run','Start']);
    call('VisualElement','Add',root,card);set('opacity',1);tick(1);
    assert.equal(resolved(),1);
    assert.equal(events.length,5);
});

test('Color, scale, translation and rotation animate only on matched USS properties',()=>{
    const {set,get,resolved,events,tick}=panel({keys:['background-color','scale','translate','rotate'],times:[.5],easing:['Linear']});
    tick();tick();
    set('opacity',1);
    set('backgroundColor',{r:1,g:.2,b:.1,a:.75});
    set('scale',{x:2,y:3,z:1});
    set('translate',{x:{value:20,unit:0},y:{value:10,unit:0},z:0});
    set('rotate',{angle:{value:.5,unit:3},axis:{x:0,y:0,z:1}});
    tick(.25);
    assert.equal(resolved(),1);
    assert.equal(resolved('backgroundColor').a,.375);
    assert.equal(get('scale').value.x,2);
    assert.equal(resolved('scale').value.x,1.5);
    assert.equal(resolved('translate').x,10);
    assert.equal(resolved('rotate').angle.value,90);
    tick(.25);
    assert.deepEqual(events.filter(e=>e[0]==='End').map(e=>e[1]),['background-color','scale','translate','rotate']);
});

test('Timing curves match the Unity 6 computed transition functions at 25 percent progress',()=>{
    const expected=[.409375,.0625,.4375,.125,.25,.0761,.3827,.1464,.015625,.578125,.0625,.0318,.6614,.0670,
        -.0055,.9116,-.0078,-.0641,.8174,-.0438,.0273,.4727,.1172];
    for(const [mode,value] of expected.entries()){
        const {set,resolved,tick,call}=panel();
        tick();tick();
        set('transitionTimingFunction',[call('EasingFunction','op_Implicit',null,mode)]);
        set('flexGrow',1);
        tick(.5);
        assert(Math.abs(resolved('flexGrow')-value)<.00006,'mode '+mode+' got '+resolved('flexGrow'));
    }
});

test('Isolated opacity can repaint a leaf, while a size change invalidates its placement',()=>{
    const {root,card,set,tick,call}=panel(null);
    tick();tick();
    const first=root.node.rect,screen=card.panel;
    card.style.backgroundColor={r:.5,g:.25,b:0,a:.5};
    set('opacity',.75);
    assert(screen.updates?.has(card));
    tick();
    assert.equal(card.node.parts[0].color.a,.375);
    assert.equal(root.node.rect,first);
    set('opacity',.5);
    set('width',120);
    tick();
    assert.notEqual(root.node.rect,first);
    assert.equal(card.bounds.width,120);
    assert.equal(card.node.parts[0].color.a,.25);
    set('opacity',.125);
    call('VisualElement','RemoveFromHierarchy',card);
    tick();
    assert.equal(card.node,null);
    assert.equal(card.placement,null);
    assert(!screen.updates?.has(card));
});
