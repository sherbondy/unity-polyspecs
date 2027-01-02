import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';
function create(platform=11,attached=false){
    const sessions=[],ended=[];
    const adapter={inPlaceEditing:attached,keyboard(options){
        const row={...options,closes:0,patches:[]};
        sessions.push(row);
        return {update:(...args)=>row.patches.push(args),close:()=>row.closes++};
    }};
    const s=polyScene({v:1,ui:true,keyboard:true,host:{platform},layout:true,canvasApi:true,graphicMeshes:true,meshes:true,
        pictures:true,scroll:true,typography:true,choices:true,types:{$factory:{}},nodes:[{id:1},{id:2}]},[],adapter);
    const add=(id,type)=>s.call('GameObject','AddComponent',s.map[id].components.GameObject,[],type);
    const input=add(1,'UI.InputField'),text=add(2,'UI.Text');
    const run=(op,...args)=>s.call(input.$type,op,input,args),tick=()=>s.tick(1/30);
    const k=(op,...args)=>s.call('TouchScreenKeyboard',op,null,args);
    const policy=mode=>k('set_inPlaceEditingBehavior',mode);
    run('set_textComponent',text);run('set_text','Pine');
    s.listen(run('get_onEndEdit'),'AddListener',[{$nativeDelegate:text=>ended.push(text)}]);
    return {s,run,tick,k,policy,sessions,ended,adapter};
}
test('in-place policy honors the explicit overrides before sampling the attached keyboard',()=>{
    for(const attached of [false,true]){
        const {k,policy}=create(11,attached);
        assert.equal(k('get_inPlaceEditingBehavior'),0);
        for(const [mode,expected] of [[1,1],[2,0],[0,+attached],[17,+attached]]){
            policy(mode);
            assert.equal(k('get_inPlaceEditingBehavior'),mode);
            assert.equal(k('get_isInPlaceEditingAllowed'),expected);
        }
    }
});
test('mobile fields drop a stale IME session when editing policy changes and reopen with the new policy',()=>{
    const {k,run,policy,tick,sessions,ended}=create();
    run('ActivateInputField');
    assert.equal(sessions.length,1);
    const initial=sessions[0];
    assert.ok(initial.hidePreview);
    assert.equal(k('get_hideInput'),1);
    initial.change('Pine tree',9,9);
    tick();
    policy(1);
    assert.equal(run('get_isFocused'),1);
    tick();
    assert.equal(initial.closes,1);
    assert.deepEqual(ended,['Pine tree']);
    assert.equal(run('get_isFocused'),0);
    run('ActivateInputField');
    assert.equal(sessions.length,1);
    assert.equal(k('get_visible'),0);
    assert.equal(run('get_isFocused'),1);
    initial.change('old',3,3);initial.dismiss();
    tick();
    assert.equal(run('get_text'),'Pine tree');
    policy(2);tick();
    assert.equal(run('get_isFocused'),0);
    run('set_shouldHideMobileInput',0);
    run('ActivateInputField');
    assert.equal(sessions.length,2);
    assert.equal(k('get_hideInput'),0);
    assert.equal(k('get_visible'),1);
    policy(0);tick();
    assert.equal(run('get_isFocused'),1);
    assert.equal(sessions[1].closes,0);
});
test('automatic editing tracks host attachment, respects field suppression and keeps explicit opens independent',()=>{
    const {s,k,policy,run,sessions,adapter,tick}=create(11,true);
    run('ActivateInputField');
    assert.equal(sessions.length,0);
    adapter.inPlaceEditing=false;
    tick();
    assert.equal(run('get_isFocused'),0);
    run('set_shouldHideSoftKeyboard',1);
    run('ActivateInputField');
    assert.equal(sessions.length,0);
    run('DeactivateInputField');
    policy(1);
    k('set_hideInput',1);
    const keyboard=k('Open','Lake',0,1,0,0,0,'',16);
    const op=(key,...args)=>s.call('TouchScreenKeyboard',key,keyboard,args);
    assert.equal(op('get_active'),1);
    assert.equal(sessions.length,1);
    assert.ok(sessions[0].hidePreview);
    op('set_characterLimit',3);
    sessions[0].change('S🌊a',4,4);
    tick();
    assert.equal(op('get_text'),'S🌊');
    assert.equal(op('get_characterLimit'),3);
    op('set_active',0);
    assert.equal(op('get_active'),0);
    assert.equal(sessions[0].closes,1);
});
test('a change in the override does not tear down an unchanged effective setting',()=>{
    const {k,run,sessions,policy,tick}=create(39,true);
    policy(1);
    run('ActivateInputField');
    assert.equal(sessions.length,1);
    assert.equal(k('get_isInPlaceEditingAllowed'),1);
    policy(0);tick();
    assert.equal(run('get_isFocused'),1);
    assert.equal(sessions[0].closes,0);
});

// Exercise the same keyboard adapter that Lens Studio loads. Hosts without
// this optional callback must preserve the prior text-session contract.
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
function kindSession(modern=true){
    const sample=create(11);
    const keyboardKind={None:0,Unknown:1,AR:2,Physical:3,Mobile:4};
    const context={TextInputSystem:{KeyboardOptions:modern?class{onKeyboardKindChanged=null;onUpdateText=null}:class{},
        KeyboardType:{Text:0},ReturnKeyType:{Done:0},KeyboardKind:keyboardKind},vec2:class{constructor(x,y){this.x=x;this.y=y}}};
    const bind=runInNewContext(readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/keyboard.js','utf8')+'\npolyKeyboardSession',context);
    const options=[],input={requestKeyboard:o=>options.push(o),dismissKeyboard(){}};
    sample.adapter.keyboard=field=>bind(input,field);
    return {...sample,options,keyboardKind};
}
test('active sessions can change keyboard kind without losing edits, focus or privacy state',()=>{
    const {k,run,tick,policy,options,keyboardKind:kind,ended}=kindSession();
    run('ActivateInputField');
    const o=options[0];
    assert.equal(o.enablePreview,false);
    o.onKeyboardKindChanged(kind.AR);
    tick();
    assert.equal(k('get_visible'),1);
    assert.equal(k('get_isInPlaceEditingAllowed'),0);
    o.onKeyboardKindChanged(kind.Physical);
    o.onUpdateText({text:'Café',selectionStart:4,selectionEnd:4});
    tick();
    assert.equal(k('get_visible'),0);
    assert.equal(k('get_isInPlaceEditingAllowed'),1);
    assert.equal(run('get_isFocused'),1);
    assert.equal(run('get_text'),'Café');
    policy(2);tick();
    assert.equal(k('get_isInPlaceEditingAllowed'),0);
    assert.equal(options.length,1);
    o.onKeyboardKindChanged(kind.None);
    assert.equal(k('get_visible'),0);
    o.onKeyboardKindChanged(kind.Mobile);
    o.onUpdateText({text:'Café屋',selectionStart:5,selectionEnd:5});
    tick();
    assert.equal(k('get_visible'),1);
    assert.deepEqual(ended,[]);
    o.onKeyboardStateChanged(false);
    tick();
    assert.equal(k('get_visible'),0);
    assert.equal(run('get_isFocused'),0);
    policy(0);run('ActivateInputField');
    o.onKeyboardKindChanged(kind.Physical);
    assert.equal(k('get_isInPlaceEditingAllowed'),0);
    assert.equal(options.length,2);
});
test('explicit keyboards expose active separately from visible across device handoff',()=>{
    const {s,k,options,keyboardKind:kind,tick}=kindSession();
    const key=k('Open','');
    const active=()=>s.call('TouchScreenKeyboard','get_active',key,[]);
    options[0].onKeyboardKindChanged(kind.None);
    assert.equal(k('get_visible'),0);
    assert.equal(active(),1);
    options[0].onKeyboardKindChanged(kind.Physical);
    assert.equal(k('get_isInPlaceEditingAllowed'),1);
    options[0].onUpdateText({text:'風',selectionStart:1,selectionEnd:1});
    tick();
    assert.equal(s.call('TouchScreenKeyboard','get_text',key,[]),'風');
    options[0].onKeyboardStateChanged(false);tick();
    assert.equal(active(),0);
    assert.equal(k('get_isInPlaceEditingAllowed'),0);
});
test('a host without keyboard kind events still supports selection and edits',()=>{
    const {run,k,tick,options}=kindSession(false);
    run('ActivateInputField');
    assert.equal('onKeyboardKindChanged' in options[0],false);
    assert.equal(k('get_visible'),1);
    options[0].onTextChanged('Oak',{x:3,y:3});
    tick();
    assert.equal(run('get_text'),'Oak');
});
