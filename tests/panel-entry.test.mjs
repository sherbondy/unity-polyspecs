import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const M=polyMath();
const api='UIElements.';
function page(defaults){
    const chars=' Wi?';
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,editFields:true,scroll:true,scrollers:true,keyboard:true,panelSelection:true,
        panelMetrics:true,worldText:true,typography:true,panelSurfaces:true,styleSheets:true,
        characters:chars,fonts:[{name:'Face',rows:{},panelMetrics:{
            sample:20,scale:1,ascent:16,descent:-4,height:24,advances:[5,16.25,4,8,7.5,9]
        }}],toolkit:{graphic:{mesh:'unit'}},xr:{hands:true},aspect:1.6,ortho:1,
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{defaults,width:480,height:300,
        root:{rect:[0,0,480,300],children:[{type:api+'TextField',value:'WiW',entry:{hideSoftKeyboard:true},rect:[0,0,190,75],
            panelFont:0,fontSize:20,align:0,whiteSpace:1}]}}}}]},[],{});
    const root=s.map[1].document.panel.root,e=root.children[0];

    const edit=(key,...args)=>s.call(api+'TextInputBaseField`1',key,e,args);
    const selection=edit('get_textSelection');
    const sel=(key,...args)=>s.call(api+'ITextSelection',key,selection,args);
    const tick=()=>s.tick(1/60);
    tick();
    const focus=()=>{s.call(api+'Focusable','Focus',e,[]);tick()};
    const lines=()=>{s.call(api+'TextField','set_multiline',e,[1]);tick()};
    return {s,e,edit,sel,tick,focus,lines};
}

test('A field uses the same advances to place the caret and to measure its content',()=>{
    const {e,edit,sel,tick,focus}=page();
    focus();
    edit('SelectRange',1,1);tick();
    assert.equal(edit('get_textEdition'),edit('get_textSelection'));
    assert.equal(edit('get_textSelection'),e.fieldBody.children[0]);
    assert.deepEqual({...edit('MeasureTextSize','WiW',NaN,0,NaN,0)},{x:37,y:20});
    const p=sel('GetCursorPositionFromStringIndex',1);
    assert.deepEqual({...p},{x:16.25,y:20});
    assert.deepEqual(edit('get_cursorPosition'),p);
    const caret=e.fieldNodes.caret;
    assert.equal(caret.p.x+95-caret.rect[2]*.5,p.x);
    edit('SelectRange',2,1);tick();
    assert.equal(e.fieldNodes.caret.rect[2],4);
    assert.equal(e.fieldNodes.face.label.panelLayout.items[2].x,20.25);
});

test('Text selection survives adding and removing a real multitouch scroll view',()=>{
    const {s,e,edit,sel,lines,tick}=page();
    const original=edit('get_textSelection');
    assert.equal(edit('get_verticalScrollerVisibility'),2);
    assert.equal(edit('SetVerticalScrollerVisibility',1),0);
    assert.equal(edit('get_verticalScrollerVisibility'),2);
    lines();
    edit('SetValueWithoutNotify','WiW\nWiW\nWiW\nWiW\nWiW');tick();
    edit('SelectRange',2,1);
    assert.equal(edit('SetVerticalScrollerVisibility',0),1);tick();
    const view=e.fieldBody.children[0];
    assert.equal(view.kind,'ScrollView');
    assert.equal(view.children[0],original);
    assert.equal(sel('get_cursorIndex'),2);
    assert.equal(sel('get_selectIndex'),1);
    assert.equal(view.scrolling.bars[1].high,41);
    s.call(api+'ScrollView','set_scrollOffset',view,[{x:0,y:30}]);tick();
    assert.equal(view.body.p.y,30);
    edit('set_verticalScrollerVisibility',1);tick();
    assert.equal(view.scrolling.verticalScrollerVisibility,1);
    s.call(api+'TextField','set_multiline',e,[0]);tick();
    assert.equal(view.panel,null);
    assert.equal(e.fieldBody.children[0],original);
    assert.equal(edit('get_verticalScrollerVisibility'),1);
});

test('A multiline selection follows line breaks and masks a password before glyph lookup',()=>{
    const {e,edit,lines,tick,focus}=page();
    lines();
    edit('SetValueWithoutNotify','Wi\nWi');focus();
    edit('SelectRange',1,4);tick();
    assert.equal(e.fieldNodes.marks.filter(m=>m.active).length,2);
    assert.equal(e.fieldNodes.marks[0].rect[2],4);
    assert.equal(e.fieldNodes.marks[1].rect[2],16.25);
    edit('set_maskChar',105);edit('set_isPasswordField',1);tick();
    const displayed=e.fieldNodes.face.label;
    assert.equal(displayed.text,'iiiii');
    assert(displayed.panelLayout.items.every(i=>i.ch==='i'));
    assert.equal(edit('get_value'),'Wi\nWi');
});

test('Tracked rays scroll multiline text and taps enter the field',()=>{
    const {s,e,edit,lines,tick}=page();
    lines();edit('SetValueWithoutNotify','WiW\nWiW\nWiW\nWiW\nWiW\nWiW');tick();
    edit('set_verticalScrollerVisibility',0);tick();
    const inner=e.fieldView;
    s.call(api+'ScrollView','set_scrollDecelerationRate',inner,[0]);
    const pin=s.project(inner.node,M.v(),false);
    const w=s.world(inner.node),normal=M.rotate(w.q,M.v(0,0,1));
    function move(dy,held=true){
        const pt=M.add(pin,M.rotate(w.q,M.v(0,dy*w.s.y,0)));
        const origin=M.sub(pt,M.scale(normal,.4));
        s.spatial.update({slot:2,mode:1,x:.5,y:.5,held,strength:+held,ray:[...M.ar(origin),...M.ar(normal)]});
        tick();
    }

    move(0,false);move(0);move(16);move(26);move(26,false);
    assert.ok(Math.abs(inner.body.p.y-26)<.001);
    move(0,false);move(0);move(0,false);
    assert.equal(e.panel.focus?.focusedElement===e,true);
});

test('Single-line silent assignment keeps the raw value for a later multiline view',()=>{
    const {e,edit,lines,tick}=page();
    edit('SetValueWithoutNotify','Wi\nWi');
    assert.equal(edit('get_value'),'Wi\nWi');
    assert.equal(edit('get_text'),'WiWi');
    lines();
    assert.equal(edit('get_text'),'Wi\nWi');
    edit('set_verticalScrollerVisibility',0);tick();
    const view=e.fieldView;
    edit('set_verticalScrollerVisibility',2);tick();
    assert.equal(e.fieldView,view);
    assert.equal(view.scrolling.verticalScrollerVisibility,2);
});

test('The installed theme controls input padding, text alignment and scroll bars through remounts',()=>{
    const input={paddingLeft:5,paddingRight:9,paddingTop:3,paddingBottom:8,
        borderLeftWidth:2,borderRightWidth:2,borderTopWidth:1,borderBottomWidth:1};
    const text={paddingLeft:3,paddingRight:4};
    const {s,e,edit,sel,tick,lines}=page({
        $inputTextField:{input:{...input,unityTextAlign:3},text},
        $inputMultiline:{input:{...input,unityTextAlign:0},text},
        $inputScroll:{input:{...input,unityTextAlign:0},shell:{},text:{paddingLeft:1,paddingRight:2},gutter:22}
    });
    const leaf=edit('get_textSelection');
    const query=kind=>s.call(api+'UQueryExtensions','Q',null,[e,null,null],api+kind);
    const layout=()=>Array.from(leaf.slot);
    assert.deepEqual(layout(),[7,4,172,62]);
    assert.deepEqual({...sel('GetCursorPositionFromStringIndex',1)},{x:19.25,y:41});
    lines();
    assert.deepEqual(layout(),[0,0,172,62]);
    assert.equal(sel('GetCursorPositionFromStringIndex',1).y,20);
    edit('SetValueWithoutNotify','WiW\nWiW\nWiW\nWiW\nWiW');
    edit('SetVerticalScrollerVisibility',0);tick();
    assert.equal(query('TextElement'),leaf);
    assert.equal(query('Button')?.kind,'Button');
    assert.deepEqual(layout(),[0,0,150,116]);
    edit('set_verticalScrollerVisibility',2);tick();
    assert.deepEqual(layout(),[0,0,172,116]);
    s.call(api+'TextField','set_multiline',e,[0]);tick();
    assert.equal(query('TextElement'),leaf);
    assert.deepEqual(layout(),[7,4,Math.max(172,Math.ceil(36.5*5)+7),62]);
    assert.equal(sel('GetCursorPositionFromStringIndex',0).y,41);
});
