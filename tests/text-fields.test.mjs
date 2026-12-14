import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const M=polyMath(),api='UIElements.',focusable=api+'Focusable',field=api+'TextInputBaseField`1';
function example(overrides={}){
    const calls=[],sessions=[],events=[];
    const adapter={keyboard:request=>{
        const state={request,closed:0,updates:[]};sessions.push(state);
        return {close:()=>state.closed++,update:(...args)=>state.updates.push(args)};
    }};
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,keyboard:true,editFields:true,
        toolkit:{graphic:{mesh:'unit'}},xr:{hands:true},aspect:1.6,ortho:1,
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{width:480,height:300,
            root:{rect:[0,0,480,300],children:[
                {name:'Mark',type:api+'TextField',rect:[10,30,324,60],value:'Map',entry:{},ignore:true,...overrides},
                {name:'Score',type:api+'IntegerField',rect:[10,120,324,60],value:13,entry:{},ignore:true},
                {name:'Go',type:api+'Button',rect:[10,210,324,60]}
            ]}}}}]},calls,adapter);
    const panel=s.map[1].document.panel,[mark,score,go]=panel.root.children;
    function tick(){s.tick(1/60)}
    function on(e,type,fn){
        const id=calls.push((s,[ev])=>fn(ev))-1;
        s.call(api+'CallbackEventHandler','RegisterCallback',e,[{id,args:1},0],
            api+type,'UIElements.EventCallback`1');
    }
    function hit(e,held=false,tip=null){
        const w=s.world(e.node),normal=M.rotate(w.q,M.v(0,0,1)),origin=M.sub(w.p,M.scale(normal,.4));
        const data={slot:2,mode:1,x:.5,y:.5,held,strength:+held,ray:[...M.ar(origin),...M.ar(normal)]};
        if(tip!=null){
            data.joints=Array(182).fill(0);data.mask=1<<10;
            data.joints.splice(70,7,w.p.x,w.p.y,w.p.z-tip,0,0,0,1);
        }
        s.spatial.update(data);tick();
    }
    function track(e){
        on(e,'InputEvent',x=>events.push('I '+x.previousData+'>'+x.newData+'@'+e.text+'/'+e.value));
        on(e,'ChangeEvent`1',x=>events.push('V '+x.previousValue+'>'+x.newValue+'@'+e.text+'/'+e.value));
        on(e,'FocusInEvent',()=>events.push('in'));
        on(e,'FocusOutEvent',()=>events.push('out'));
        on(e,'BlurEvent',()=>events.push('blur'));
    }
    const entry=(name,...a)=>s.call(field,name,mark,a);
    const focus=e=>s.call(focusable,'Focus',e,[]);
    const blur=e=>s.call(focusable,'Blur',e,[]);
    tick();
    return {s,panel,mark,score,go,events,sessions,tick,hit,on,track,entry,focus,blur};
}
test('shared keyboard routes input and change in Unity order and commits a delayed edit before blur',()=>{
    const {mark,go,events,sessions,tick,hit,track,entry,panel}=example();
    track(mark);hit(mark);hit(mark,true);hit(mark);
    assert.equal(sessions.length,1);
    const {request}=sessions[0];
    assert.equal(request.text,'Map');
    assert.deepEqual(events,['in']);
    assert.equal(panel.focus.focusedElement,mark);
    assert.deepEqual([entry('get_cursorIndex'),entry('get_selectIndex')],[0,3]);
    request.change('O');request.change('Ok');tick();
    assert.deepEqual(events.splice(1),['I Map>O@O/O','V Map>O@O/O','I O>Ok@Ok/Ok','V O>Ok@Ok/Ok']);
    entry('set_isDelayed',1);
    request.change('OkN');request.change('OkNo');tick();
    assert.equal(mark.text,'OkNo');assert.equal(mark.value,'Ok');
    hit(go,true);hit(go);
    assert.equal(mark.value,'OkNo');
    assert.deepEqual(events.slice(1),['I Ok>OkN@OkN/Ok','I OkN>OkNo@OkNo/Ok','V Ok>OkNo@OkNo/OkNo','out','blur']);
    assert.equal(sessions[0].closed,1);
    request.change('stale');tick();
    assert.equal(mark.text,'OkNo');
});
test('selection, limits and no-notify changes keep value separate from visible UTF-16 input',()=>{
    const {s,mark,events,sessions,tick,track,entry,focus}=example();
    track(mark);
    entry('set_maxLength',4);
    s.call(api+'TextField','SetValueWithoutNotify',mark,['Ocean']);tick();
    assert.equal(mark.text,'Ocea');assert.equal(mark.value,'Ocean');
    assert.equal(mark.fieldNodes.face.label.text,'Ocea');
    assert.deepEqual(events,[]);
    focus(mark);entry('SelectRange',1,3);
    assert.equal(s.call(api+'ITextSelection','HasSelection',mark,[]),1);
    assert.deepEqual(sessions[0].updates.at(-1),['Ocea',3,1]);
    sessions[0].request.change('AB🚤C',5,5);tick();
    assert.equal(mark.text,'AB🚤');assert.equal(mark.value,'AB🚤');
    assert.deepEqual(sessions[0].updates.at(-1),['AB🚤',4,4]);
    entry('set_maxLength',3);
    assert.equal(mark.text,'AB');assert.equal(mark.value,'AB🚤');
    entry('set_maxLength',0);
    assert.equal(mark.text,'');
    entry('set_maxLength',-1);
    s.call(api+'TextField','set_value',mark,[null]);
    assert.equal(mark.value,null);
    assert.equal(mark.text,'');
});
test('numeric field keeps partial edits and commits after blur',()=>{
    const {s,score,tick,events,sessions,track,focus,blur}=example();
    track(score);focus(score);
    const port=sessions[0].request;
    assert.equal(port.layout,'Num');
    port.change('7');tick();
    s.call(field,'set_isDelayed',score,[1]);
    port.change('-');port.change('-5');tick();
    assert.equal(score.value,7);assert.equal(score.text,'-5');
    blur(score);tick();
    assert.equal(score.value,-5);
    assert.deepEqual(events,['in','I 13>7@7/7','V 13>7@7/7','I 7>-@-/7','I ->-5@-5/7','out','blur','V 7>-5@-5/-5']);
});
test('password edits stay masked, read-only fields never open a keyboard and inactive panels lose focus',()=>{
    const {s,mark,score,panel,tick,sessions,focus,entry}=example({value:'',entry:{
        placeholder:'Call sign',isPasswordField:true,maskChar:35
    }});
    assert.equal(mark.fieldNodes.face.label.text,'Call sign');
    focus(mark);
    assert.equal(sessions[0].request.secure,true);
    assert.equal(sessions[0].request.layout,'Password');
    sessions[0].request.change('Dawn');tick();
    assert.equal(mark.fieldNodes.face.label.text,'####');
    assert(!s.nodes.some(n=>n.label?.text.includes('Dawn')));
    entry('set_isReadOnly',1);tick();
    assert.equal(sessions[0].closed,1);
    focus(score);focus(mark);tick();
    assert.equal(sessions.length,2);
    assert.equal(sessions[1].closed,1);
    entry('set_isReadOnly',0);tick();
    assert.equal(sessions.length,3);
    s.call(api+'VisualElement','RemoveFromHierarchy',mark,[]);tick();
    assert.equal(sessions[2].closed,1);assert.equal(panel.focus.focusedElement,null);
});
test('reentrant handlers can retire a field and redirect focus without leaking a keyboard session',()=>{
    const {s,mark,tick,score,go,sessions,on,focus,entry,panel}=example();
    const log=[];
    on(mark,'FocusOutEvent',()=>{
        log.push('leaving');
        s.call(api+'VisualElement','SetEnabled',mark,[0]);
    });
    on(mark,'BlurEvent',()=>{log.push('blur');focus(score)});
    entry('set_isDelayed',1);
    focus(mark);
    sessions[0].request.change('Dawn');tick();
    focus(go);tick();
    assert.deepEqual(log,['leaving','blur']);
    assert.equal(mark.value,'Dawn');
    assert.equal(panel.focus.focusedElement,score);
    assert.equal(sessions.length,2);
    assert.equal(sessions[0].closed,1);
    sessions[0].request.change('Late');sessions[0].request.dismiss();tick();
    assert.equal(mark.value,'Dawn');
    sessions[1].request.selection(0,1);
    sessions[1].request.change('92');
    s.call(api+'VisualElement','SetEnabled',score,[0]);tick();
    assert.equal(score.value,13);
    assert.equal(sessions[1].closed,1);
    assert.equal(panel.focus.focusedElement,null);
});
test('numeric text controls preserve exact 64-bit values on edit and clamp overflow',()=>{
    for(const [kind,typed,expected] of [
        ['LongField','-9223372036854775808','-9223372036854775808'],
        ['UnsignedLongField','18446744073709551615','18446744073709551615'],
        ['LongField','9223372036854775808','9223372036854775807'],
        ['UnsignedLongField','-5','0'],
        ['UnsignedIntegerField','4300000000','4294967295'],
        ['IntegerField','-5000000000','-2147483648']
    ]){
        const {mark,tick,focus,sessions}=example({type:api+kind,value:3});
        focus(mark);
        sessions[0].request.change(typed);sessions[0].request.submit();tick();
        assert.equal(mark.text,expected,kind);
        assert.equal(mark.fieldNodes.face.label.text,expected,kind);
    }
});
test('numeric partial edits retain the last valid value and format again on commit',()=>{
    const {mark,s,sessions,tick,focus}=example({type:api+'FloatField',value:1.5});
    focus(mark);
    const q=sessions[0].request;
    q.change('1.78e');tick();
    assert.equal(mark.text,'1.78e');assert.equal(mark.value,1.5);
    q.change('1.78e-2');q.submit();tick();
    assert.equal(mark.value,Math.fround(.0178));
    assert.equal(mark.text,'0.0178');
    s.call(api+'TextValueField`1','set_formatString',mark,['F2']);
    assert.equal(mark.text,'0.02');
});
