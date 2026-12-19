import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {polyScene} from '../tools/runtime.mjs';

const source=readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/keyboard.js','utf8');
function platform(){
    const sessions=[],writes=[];
    const api={
        KeyboardOptions:class {
            onSetComposingRegion=null;onSetComposingText=null;onCommitText=null;
            onBeginBatchEdit=null;onEndBatchEdit=null;onUpdateText=null;onPerformEditorAction=null
        },
        TextUpdate:class{},KeyboardType:{Text:0,Password:1},ReturnKeyType:{Return:2,Done:0},
        TextFieldAction:{Unset:0,Search:1,Go:2,Next:3,Send:4,NewLine:5,Done:6}
    };
    const system={requestKeyboard:o=>sessions.push(o),updateText:v=>writes.push(v),dismissKeyboard(){}};
    const keyboard=runInNewContext(source+'\npolyKeyboard',{global:{textInputSystem:system},
        vec2:class{constructor(x,y){this.x=x;this.y=y}},
        TextInputSystem:api,require:id=>assert.equal(id,'LensStudio:TextInputModule')});
    return {keyboard,sessions,writes};
}
function editor(initial,options={}){
    const p=platform(),compositions=[],changes=[],selections=[],end=[];
    const driver=p.keyboard({
        text:initial,layout:'Text',change:(...args)=>changes.push(args),selection:(...args)=>selections.push(args),
        compose:(...args)=>compositions.push(args),submit:()=>end.push('submit'),dismiss:()=>end.push('dismiss'),
        error:()=>end.push('error'),...options
    });
    return {...p,driver,o:p.sessions[0],compositions,changes,selections,end};
}
test('IME-only replacement keeps the provisional word separate and honors a reversed region',()=>{
    const {o,compositions,changes,end}=editor('東🐋西',{anchor:3,focus:1});
    o.onSetComposingText('え',1);
    o.onSetComposingText('えき',1);
    o.onSetSelection(2,2);
    o.onUpdateText({text:'東えき西',selectionStart:3,selectionEnd:3});
    assert.deepEqual(changes,[]);
    o.onCommitText('駅',1);
    assert.deepEqual(changes,[['東駅西',2,2]]);
    assert.deepEqual(compositions.map(([s])=>s),['え','えき','']);
    o.onSetComposingRegion(2,1);
    o.onCommitText('京',0);
    o.onCommitText('都',-1);
    assert.deepEqual(changes.slice(1),[['東京西',1,1],['東都京西',0,0]]);
    o.onPerformEditorAction(6);o.onReturnKeyPressed();
    assert.deepEqual(end,['submit']);
});

test('full updates and replacements in either order commit once while repeated characters survive',()=>{
    const {o,changes,driver}=editor('');
    o.onCommitText('ם',1);
    o.onTextChanged('ם',{x:1,y:1});
    o.onUpdateText({text:'ם',selectionStart:1,selectionEnd:1});
    o.onCommitText('ם',1);
    o.onUpdateText({text:'םםA',selectionStart:3,selectionEnd:3});
    o.onCommitText('A',1);
    o.onCommitText('A',1);
    o.onTextChanged('םםAAx',{x:5,y:5});
    driver.flush();
    o.onCommitText('x',1);
    assert.deepEqual(changes.map(v=>v[0]),['ם','םם','םםA','םםAA','םםAAx','םםAAxx']);
});
test('nested batches postpone writes and stale callbacks cannot reach another session',()=>{
    const {o,changes,driver,writes,selections,end}=editor('one');
    o.onBeginBatchEdit();o.onBeginBatchEdit();
    driver.update('α',1,1);driver.update('a🦉',2,3);
    o.onEndBatchEdit();driver.flush();
    assert.equal(writes.length,0);
    o.onEndBatchEdit();
    assert.equal(writes.length,1);
    assert.deepEqual({...writes[0]},{text:'a🦉',selectionStart:1,selectionEnd:3});
    o.onCommitText('雪',1);
    assert.deepEqual(changes,[['a雪',2,2]]);
    o.onKeyboardStateChanged(false);
    o.onCommitText('ghost',1);o.onSetSelection(0,0);o.onError();o.onReturnKeyPressed();
    assert.deepEqual(end,['dismiss']);assert.deepEqual(selections,[]);assert.equal(changes.length,1);
});
function standalone(value,secure=false,multiline=false){
    const p=platform(),s=polyScene({v:1,keyboard:true,nodes:[]},[],{keyboard:p.keyboard});
    const call=(t,name,...args)=>s.call(typeof t==='string'?t:t.$type,name,typeof t==='string'?null:t,args);
    const k=call('TouchScreenKeyboard','Open',value,0,false,multiline,secure);
    return {...p,s,k,o:p.sessions.at(-1),call,tick:()=>s.tick(1/30)};
}
test('explicit keyboard handles secure IME commits without copying composition to Input',()=>{
    const {o,k,call,tick}=standalone('',true);
    assert.equal(o.enablePreview,false);
    o.onSetComposingText('ひ',1);tick();assert.equal(call('Input','get_compositionString'),'');
    o.onCommitText('日',1);tick();
    assert.equal(call(k,'get_text'),'日');
    assert.equal(call('Input','get_inputString'),'');
});
test('two callback families, immediate submit and UTF-16 selection preserve the same committed buffer',()=>{
    const {o,k,call,tick}=standalone('🌙');
    o.onSetComposingText('kat',1);tick();
    assert.equal(call('Input','get_compositionString'),'kat');
    assert.equal(call('Input','get_inputString'),'');
    assert.equal(call(k,'get_text'),'🌙');
    o.onCommitText('片',1);o.onTextChanged('🌙片',{x:3,y:3});tick();
    assert.equal(call('Input','get_inputString'),'片');
    assert.equal(call('Input','get_compositionString'),'');
    o.onSetSelection(0,2);o.onSetComposingText('나',1);o.onPerformEditorAction(4);
    tick();assert.equal(call(k,'get_text'),'나片');
    assert.equal(call(k,'get_status'),1);
    assert.equal(call('Input','get_inputString'),'\b\b나\n');
});

function inputSession(){
    const p=platform();
    const s=polyScene({v:1,input:[],textEvents:true,keyboard:true,nodes:[],
        keyNames:{0:'None',1:'Space',2:'Enter',15:'A',55:'LeftMeta',111:'IMESelected'}},[],{keyboard:p.keyboard});
    const call=(t,name,...args)=>s.call(typeof t==='string'?t:t.$type,name,typeof t==='string'?null:t,args);
    const k=call('InputSystem.Keyboard','get_current');
    const open=(text='',secure=false)=>call('TouchScreenKeyboard','Open',text,0,false,false,secure);
    return {...p,s,k,open,call,tick:()=>s.tick(1/30)};
}
test('Input System keyboard composition events have value semantics and preserve UTF-16 code units',()=>{
    const {s,k,call,open,tick,sessions}=inputSession();
    assert.equal(k,s.call('InputSystem.InputSystem','GetDevice',null,[],'InputSystem.Keyboard'));
    const edits=[],symbols=[];
    const composition={id:-1,$nativeDelegate:arg=>{
        edits.push(call(arg,'ToString'));
        const row=[];
        for(let i=0;i<call(arg,'get_Count');i++)row.push(call(arg,'get_Item',i));
        assert.equal(String.fromCharCode(...row),edits.at(-1));
        const iter=call(arg,'GetEnumerator'),codes=[];
        while(s.nextItem(iter))codes.push(s.currentItem(iter,false));
        assert.deepEqual(codes,row);
        assert.throws(()=>call(arg,'get_Item',row.length),e=>e.$type==='System.ArgumentOutOfRangeException');
    }};
    const text={id:-2,$nativeDelegate:v=>symbols.push(v)};
    call(k,'add_onIMECompositionChange',composition);call(k,'add_onTextInput',text);
    call(k,'SetIMEEnabled',1);call(k,'SetIMECursorPosition',{x:42,y:5});
    assert.equal(call('Input','get_compositionCursorPos').y,5);
    const selected=call(k,'get_imeSelected');
    open();
    const o=sessions.at(-1);
    o.onSetComposingText('に🦉',1);assert.deepEqual(edits,[]);
    tick();
    assert.deepEqual(edits,['に🦉']);assert.equal(call(selected,'get_isPressed'),1);
    o.onCommitText('日🌞',1);tick();
    assert.deepEqual(edits,['に🦉','']);assert.equal(call(selected,'get_isPressed'),0);
    assert.equal(String.fromCharCode(...symbols),'日🌞');
    call(k,'SetIMEEnabled',0);o.onSetComposingText('x',1);tick();
    assert.equal(edits.length,2);
    call(k,'remove_onTextInput',text);call(k,'remove_onIMECompositionChange',composition);
    o.onCommitText('x',1);tick();
    call(k,'OnTextInput',95);call(k,'OnIMECompositionChanged',call('InputSystem.LowLevel.IMECompositionString','.ctor','y'));
    assert.equal(edits.length,2);assert.equal(symbols.length,3);
});
test('key index, modifier aliases, layout queries and synthetic control agree',()=>{
    const {k,call}=inputSession();
    assert.equal(call(k,'get_allKeys').length,5);
    const apple=call(k,'get_leftAppleKey');
    assert.equal(apple,call(k,'get_Item',55));assert.equal(apple,call(k,'get_leftCommandKey'));
    assert.equal(call(apple,'get_keyCode'),55);
    assert.equal(call(k,'FindKeyOnCurrentKeyboardLayout','A'),call(k,'get_aKey'));
    assert.equal(call(k,'FindKeyOnCurrentKeyboardLayout','unknown'),null);
    assert.equal(call(k,'get_keyboardLayout'),null);
    assert.notEqual(call(k,'get_Item',111),call(k,'get_imeSelected'));
    assert.throws(()=>call(k,'get_Item',0),e=>e.$type==='System.ArgumentOutOfRangeException');
});

test('uGUI shows a preedit and selection while preserving the value, callbacks and password privacy',()=>{
    const p=platform(),edits=[];
    const s=polyScene({v:1,ui:true,keyboard:true,layout:true,canvasApi:true,graphicMeshes:true,meshes:true,
        pictures:true,scroll:true,typography:true,choices:true,types:{$factory:{}},nodes:[{id:1},{id:2}]},[],{keyboard:p.keyboard});
    const add=(id,type)=>s.call('GameObject','AddComponent',s.map[id].components.GameObject,[],type);
    const input=add(1,'UI.InputField'),text=add(2,'UI.Text'),label=text.$node;
    const run=(op,...args)=>s.call(input.$type,op,input,args);
    const tick=()=>s.tick(1/30);
    run('set_textComponent',text);run('set_text','A🦉Z');
    s.listen(run('get_onValueChanged'),'AddListener',[{$nativeDelegate:v=>edits.push(v)}]);
    run('ActivateInputField');
    const o=p.sessions.at(-1);
    o.onSetComposingRegion(1,3);o.onSetComposingText('hu',1);
    tick();assert.equal(label.label.text,'AhuZ');assert.equal(run('get_text'),'A🦉Z');
    assert.deepEqual(edits,[]);
    o.onCommitText('湖',1);tick();assert.equal(label.label.text,'A湖Z');
    assert.deepEqual(edits,['A湖Z']);assert.equal(run('get_caretPosition'),2);
    o.onSetComposingText('zzz',1);tick();run('DeactivateInputField');
    assert.equal(label.label.text,'A湖Z');
    run('set_inputType',2);run('ActivateInputField');
    const secure=p.sessions.at(-1);
    assert.equal(secure.enablePreview,false);
    secure.onSetComposingText('PRIVATE',1);tick();assert(!label.label.text.includes('PRIVATE'));
    secure.onCommitText('Z',1);tick();assert(!label.label.text.includes('Z'));
});
test('UI Toolkit separates marked text from delayed values, accepts a multiline return and drops edits after blur',()=>{
    const p=platform(),api='UIElements.';
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,keyboard:true,editFields:true,
        toolkit:{graphic:{mesh:'unit'}},xr:{hands:true},aspect:1.6,ortho:1,
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{width:480,height:300,
            root:{rect:[0,0,480,300],children:[
                {name:'Note',type:api+'TextField',rect:[10,30,324,90],value:'Map',entry:{isDelayed:true,multiline:true},ignore:true}
            ]}}}}]},[],{keyboard:p.keyboard});
    const e=s.map[1].document.panel.root.children[0],tick=()=>s.tick(1/30);
    tick();s.call(api+'Focusable','Focus',e,[]);tick();
    const o=p.sessions.at(-1);
    assert.equal(o.returnKeyType,2);
    o.onSetComposingText('よる',1);tick();
    assert.equal(e.value,'Map');assert.equal(e.text,'Map');assert.equal(e.fieldNodes.face.label.text,'よる');
    assert(e.fieldNodes.caret.rect[2]>2);
    o.onCommitText('夜',1);tick();
    assert.equal(e.value,'Map');assert.equal(e.text,'夜');
    o.onReturnKeyPressed();tick();o.onCommitText('朝',1);tick();
    assert.equal(e.text,'夜\n朝');assert.equal(e.value,'Map');
    s.call(api+'Focusable','Blur',e,[]);tick();
    o.onCommitText('xy',1);tick();
    assert.equal(e.value,'夜\n朝');
});

test('IME replacement callbacks report the committed text even when the replacement is identical',()=>{
    const {k,call,open,tick,sessions}=inputSession();
    const out=[];
    call(k,'add_onTextInput',{id:1,$nativeDelegate:v=>out.push(v)});
    const surface=open('one');
    const o=sessions.at(-1);
    o.onSetSelection(0,3);o.onCommitText('二',1);tick();
    assert.equal(String.fromCharCode(...out),'二');
    assert.equal(call('Input','get_inputString'),'\b\b\b二');
    assert.equal(call(surface,'get_text'),'二');
    o.onSetComposingRegion(0,1);o.onCommitText('二',0);tick();
    assert.equal(call('Input','get_inputString'),'');
    assert.equal(String.fromCharCode(...out),'二二');
    assert.equal(call(surface,'get_selection').start,0);
});
test('changing to a password while focused immediately retires the old keyboard and its pending edits',()=>{
    const p=platform();
    const s=polyScene({v:1,ui:true,keyboard:true,layout:true,canvasApi:true,graphicMeshes:true,meshes:true,
        pictures:true,typography:true,types:{$factory:{}},nodes:[{id:1},{id:2}]},[],{keyboard:p.keyboard});
    const add=(id,type)=>s.call('GameObject','AddComponent',s.map[id].components.GameObject,[],type);
    const c=add(1,'UI.InputField'),label=add(2,'UI.Text');
    const run=(op,...args)=>s.call(c.$type,op,c,args);
    run('set_textComponent',label);run('ActivateInputField');
    const old=p.sessions.at(-1);
    old.onSetComposingText('abc',1);s.tick(1/30);
    run('set_contentType',7);
    const active=p.sessions.at(-1);
    assert.notEqual(active,old);
    assert.equal(active.enablePreview,false);
    old.onCommitText('private',1);active.onCommitText('甲',1);s.tick(1/30);
    assert.equal(run('get_text'),'甲');
    assert.equal(label.$node.label.text,'*');
    assert.equal(s.call('Input','get_inputString',null,[]),'');
    assert.equal(s.call('Input','get_compositionString',null,[]),'');
});

test('a return and the following commit in one update retain the newline, selection and both text events',()=>{
    const {o,k,call,tick,writes}=standalone('one abc',false,true);
    o.onSetSelection(4,7);
    o.onSetComposingText('あか',1);
    o.onPerformEditorAction(5);
    o.onReturnKeyPressed();
    o.onCommitText('青',1);
    tick();
    assert.equal(call(k,'get_text'),'one あか\n青');
    const range=call(k,'get_selection');
    assert.deepEqual([range.start,range.length],[8,0]);
    assert.equal(call(k,'get_status'),0);
    assert.equal(call('Input','get_inputString'),'\b\b\bあか\n青');
    assert.equal(writes.at(-1)?.text,'one あか\n青');
});

test('duplicate newline notifications converge without eating consecutive enter keys',()=>{
    for(const actions of [
        ['snapshot','commit','action','return'],['return','action','commit','snapshot'],
        ['commit','snapshot','return','action'],['action','return','snapshot','commit']
    ]){
        const {o,k,call,tick}=standalone('a',false,true);
        for(let i=1;i<=2;i++)for(const action of actions){
            if(action==='commit')o.onCommitText('\n',1);
            if(action==='return')o.onReturnKeyPressed();
            if(action==='action')o.onPerformEditorAction(5);
            if(action==='snapshot')o.onTextChanged('a'+'\n'.repeat(i),{x:i+1,y:i+1});
        }
        tick();
        assert.equal(call(k,'get_text'),'a\n\n',actions.join(' '));
        assert.equal(call('Input','get_inputString'),'\n\n');
    }
    const {o,k,call,tick}=standalone('one');
    o.onCommitText('\r\n',1);
    tick();
    assert.equal(call(k,'get_status'),1);
    assert.equal(call(k,'get_text'),'one');
});

test('a full replacement first reports the committed selection once, including repeated UTF-16 characters',()=>{
    for(const [text,from,to,inserted] of [
        ['aabba',1,4,'aac'],['もみじ',1,2,'みち'],['a🐳b',3,1,'🐋'],['123め',0,3,'九']
    ]){
        const next=text.slice(0,Math.min(from,to))+inserted+text.slice(Math.max(from,to));
        const cursor=Math.min(from,to)+inserted.length;
        for(const order of ['full','commit','both']){
            const {k,call,open,tick,sessions}=inputSession();
            const out=[];
            call(k,'add_onTextInput',{id:1,$nativeDelegate:v=>out.push(v)});
            const surface=open(text),o=sessions.at(-1);
            o.onSetSelection(from,to);
            o.onSetComposingText('字',1);
            if(order==='commit')o.onCommitText(inserted,1);
            o.onTextChanged(next,{x:cursor,y:cursor});
            o.onUpdateText({text:next,selectionStart:cursor,selectionEnd:cursor});
            if(order==='both')o.onCommitText(inserted,1);
            tick();
            assert.equal(call(surface,'get_text'),next,order);
            assert.equal(call('Input','get_compositionString'),'');
            assert.equal(String.fromCharCode(...out),inserted,order);
            assert.equal(call(surface,'get_selection').start,cursor);
        }
    }
});
