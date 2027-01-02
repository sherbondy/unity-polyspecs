import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const api='UIElements.';
function page(){
    const chars=' Wi?';
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,panelSelection:true,
        panelMetrics:true,worldText:true,typography:true,panelSurfaces:true,styleSheets:true,
        characters:chars,fonts:[{name:'Face',rows:{},panelMetrics:{
            sample:20,scale:1,ascent:16,descent:-4,height:24,advances:[5,16.25,4,8,7.5,9]
        }}],toolkit:{graphic:{mesh:'unit'}},aspect:1.6,ortho:1,
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{width:480,height:300,
        root:{rect:[0,0,480,300],children:[{type:api+'Label',text:'WiW',rect:[0,0,190,75],
            panelFont:0,fontSize:20,padding:[3,4,5,6],align:0,whiteSpace:1}]}}}}]},[],{});
    const root=s.map[1].document.panel.root,e=root.children[0];
    const text=(key,...args)=>s.call(api+'TextElement',key,e,args);
    const selection=(key,...args)=>s.call(api+'ITextSelection',key,e,args);
    const pos=j=>selection('GetCursorPositionFromStringIndex',j);
    const tick=()=>s.tick(1/60);
    tick();
    selection('set_isSelectable',1);
    return {s,root,e,text,selection,pos,tick};
}

test('Measurement preserves the unrounded pen, honors both size constraints and needs a face',()=>{
    const {s,text,e,pos}=page();
    const m=(...args)=>text('MeasureTextSize',...args);
    assert.deepEqual({...m('WiW',NaN,0,NaN,0)},{x:37,y:20});
    assert.deepEqual({...m('WiW',15.5,2,47.5,1)},{x:16,y:48});
    assert.deepEqual({...m('WiW',8,1,6,2)},{x:8,y:6});
    assert.deepEqual({...m('WiW',NaN,0,NaN,0,10)},{x:19,y:10});
    assert.deepEqual({...pos(1)},{x:19.25,y:24});
    assert.deepEqual({...pos(9)},{x:39.5,y:24});
    assert.equal(e.text,'WiW');
    const empty=s.call(api+'Label','.ctor',null,['Hi']);
    const v=s.call(api+'TextElement','MeasureTextSize',empty,['Hi',21,1,32,1]);
    assert.ok(Number.isNaN(v.x)&&Number.isNaN(v.y));
});

test('Text selection uses rendered character indices, wrap opportunities, line spacing and content offsets',()=>{
    const {text,selection,pos,e,tick}=page();
    text('set_text','W\niW');
    tick();
    assert.deepEqual({...pos(2)},{x:3,y:48});
    selection('SelectRange',3,2);
    assert.deepEqual({...selection('get_cursorPosition')},{x:7,y:48});
    text('set_text','<size=10>Wi</size>W');
    tick();
    assert.equal(pos(2).x,13.125);
    e.style.whiteSpace=0;e.style.unityParagraphSpacing=2;
    e.style.wordSpacing=3;e.style.width=39;
    text('set_text','Wi W\nW');
    tick();
    assert.deepEqual({...pos(3)},{x:3,y:48});
    assert.deepEqual({...pos(5)},{x:3,y:74});
});

test('Overflow elides only the rendered caption, then restores it when the box grows',()=>{
    const {e,text,tick}=page();
    Object.assign(e.style,{textOverflow:1,overflow:1,width:35});
    tick();
    assert.equal(text('get_isElided'),1);
    assert.equal(e.node.label.text,'W…');
    assert.equal(text('get_text'),'WiW');
    e.style.width=186;
    text('MarkDirtyText');tick();
    assert.equal(text('get_isElided'),0);
    assert.equal(e.node.label.text,'WiW');
});

test('built-in theme metrics work without a project Font, glyph atlas or text selection service',()=>{
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,
        toolkit:{graphic:{mesh:'unit'}},aspect:1.6,ortho:1,
        panelDefaultMetrics:{sample:20,scale:1,ascent:16,descent:-4,height:24,
            characters:' AV?',advances:[5,13,13,8,7.5,9],pairs:[65*65536+86,-2]},
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{width:480,height:300,
            root:{rect:[0,0,480,300],children:[{type:api+'Label',text:'AV',rect:[0,0,190,75],
                fontSize:20,whiteSpace:1}]}}}}]},[],{});
    const label=s.map[1].document.panel.root.children[0];
    const measure=(text,w=0,mode=0)=>s.call(api+'TextElement','MeasureTextSize',label,[text,w,mode,0,0]);
    s.tick(1/60);
    assert.deepEqual({...measure('AVAV')},{x:48,y:20});
    assert.deepEqual({...measure(' AV    AV ')},{x:53,y:20});
    assert.deepEqual({...measure(' ')},{x:0,y:24});
    assert.deepEqual({...measure('AVAV',27,2)},{x:27,y:20});
    assert.deepEqual({...measure('V…')},{x:21,y:20});
    label.style.whiteSpace=0;
    assert.deepEqual({...measure('AV AV',27,2)},{x:27,y:44});
    label.style.fontSize=10;
    assert.deepEqual({...measure('AV')},{x:12,y:10});
});
