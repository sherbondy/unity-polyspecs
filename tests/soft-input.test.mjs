import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {polyScene} from '../tools/runtime.mjs';
const type='TouchScreenKeyboard';
function scene(){
    const sessions=[];
    const s=polyScene({v:1,nodes:[{id:1,events:{module:'EventSystems.StandaloneInputModule'}}],
        ui:true,keyboard:true},[],{keyboard:request=>{
        const session={request,updates:[],closes:0};
        sessions.push(session);
        return {update:(...v)=>session.updates.push(v),close:()=>session.closes++};
    }});
    const call=(t,name,...args)=>s.call(typeof t==='string'?t:t.$type,name,typeof t==='string'?null:t,args);
    return {s,sessions,call,open:(...args)=>call(type,'Open',...args),tick:()=>s.tick(1/60)};
}
test('the software keyboard and event system share selection, composition and one-frame input data',()=>{
    const {s,sessions,call,open,tick}=scene();
    const k=open('ABC',7,false,false,false,false,'',5);
    const request=sessions[0].request;
    assert.equal(request.layout,'Email');
    const events=call('EventSystems.EventSystem','get_current');
    const module=call(events,'get_currentInputModule');
    const input=s.call('EventSystems.BaseInputModule','get_input',module,[]);
    assert.equal(input,s.component(s.map[1],'EventSystems.BaseInput'));
    request.compose('雪');
    request.change('ABC雪',4,4);
    assert.equal(call(k,'get_text'),'ABC');
    tick();
    assert.equal(call(input,'get_compositionString'),'雪');
    assert.equal(call('Input','get_inputString'),'雪');
    assert.equal(call(k,'get_text'),'ABC雪');
    request.selection(4,1);request.compose('');
    tick();
    assert.equal(call('Input','get_inputString'),'');
    assert.equal(call(k,'get_selection').start,1);
    assert.equal(call(k,'get_selection').length,3);
    const range=call('RangeInt','.ctor',1,2);
    assert.equal(call(range,'get_end'),3);
    call(k,'set_selection',range);
    assert.deepEqual(sessions[0].updates.at(-1),['ABC雪',1,3]);
    assert.throws(()=>call(k,'set_selection',call('RangeInt','.ctor',1,4)));
    request.change('A🐋B🐋',6,6);
    tick();
    assert.equal(call(k,'get_text'),'A🐋B');
    assert.deepEqual(sessions[0].updates.at(-1),['A🐋B',4,4]);
    request.submit();request.dismiss();tick();
    assert.equal(call(k,'get_status'),1);
    assert.equal(call(k,'get_wasCanceled'),0);
    assert.equal(sessions[0].closes,1);
    assert.equal(call(type,'get_visible'),0);
});
test('reopening, late callbacks, cancellation and secure input never leak across sessions',()=>{
    const {s,sessions,call,open,tick}=scene();
    const a=open('a'),b=open('',4,false,false,true);
    assert.equal(sessions[0].closes,1);
    assert.equal(sessions[1].request.layout,'Pin');
    assert.equal(call(a,'get_status'),3);
    sessions[0].request.change('old',3,3);
    sessions[1].request.change('378',3,3);
    sessions[1].request.compose('ignore');
    tick();
    assert.equal(call('Input','get_inputString'),'');
    assert.equal(call('Input','get_compositionString'),'');
    assert.equal(call(a,'get_text'),'a');
    assert.equal(call(b,'get_text'),'378');
    sessions[1].request.dismiss();tick();
    assert.equal(call(b,'get_wasCanceled'),1);
    call(a,'set_active',true);
    sessions[0].request.dismiss();tick();
    assert.equal(call(a,'get_active'),1);
    s.pause(true);
    assert.equal(call(a,'get_status'),3);
    assert.equal(call(type,'get_visible'),0);
    assert.equal(sessions[2].closes,1);
});
test('multiline Return edits the current selection, and unsupported display targeting fails explicitly',()=>{
    const {sessions,open,tick,call}=scene();
    const k=open('AAA',0,false,true);
    sessions[0].request.selection(2,1);
    sessions[0].request.submit();tick();
    assert.equal(call(k,'get_text'),'A\nA');
    assert.equal(call(k,'get_status'),0);
    assert.equal(call(k,'get_selection').start,2);
    assert.throws(()=>call(k,'set_targetDisplay',1),e=>e.$type==='System.NotSupportedException');
    call(k,'set_text','A🧊');
    call(k,'set_characterLimit',2);
    assert.equal(call(k,'get_text'),'A');
    call(k,'set_active',false);
    assert.equal(call(k,'get_done'),1);
});
test('Lens driver defers outgoing changes during an IME batch, masks preview and ignores retired edits',()=>{
    let options,closed=0;
    const edits=[],writes=[],composition=[];
    const TextInputSystem={KeyboardOptions:class{
        onSetComposingRegion=null;onSetComposingText=null;onCommitText=null;onBeginBatchEdit=null;onEndBatchEdit=null;onUpdateText=null
    },KeyboardType:{Text:0,Password:5},ReturnKeyType:{Return:2,Done:0},TextUpdate:class{}};
    const context={TextInputSystem,require:name=>assert.equal(name,'LensStudio:TextInputModule'),
        vec2:class{constructor(x,y){this.x=x;this.y=y}},
        global:{textInputSystem:{requestKeyboard:o=>{options=o},updateText:o=>writes.push(o),dismissKeyboard:()=>closed++}}};
    const request=runInNewContext(readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/keyboard.js','utf8')+'\npolyKeyboard',context);
    const data={text:'hey',anchor:3,focus:3,multiline:true,hidePreview:true,layout:'Text',
        change:(...a)=>edits.push(a),selection:()=>{},submit:()=>{},dismiss:()=>{},error:assert.fail,compose:v=>composition.push(v)};
    const driver=request(data);
    assert.equal(options.enablePreview,false);assert.equal(options.returnKeyType,2);
    options.onBeginBatchEdit();
    options.onUpdateText({text:'a🐋',selectionStart:3,selectionEnd:3});
    options.onSetComposingRegion(1,3);
    options.onSetComposingText('🦉');
    options.onCommitText();
    driver.update('x',1,1);driver.update('y',0,1);
    assert.equal(writes.length,0);
    options.onEndBatchEdit();
    assert.deepEqual(composition,['🐋','🦉','']);
    assert.deepEqual(edits,[['a🐋',3,3]]);
    assert.equal(writes.length,1);assert.equal(writes[0].text,'y');
    driver.close();options.onTextChanged('ignore',{x:0,y:1});
    assert.equal(closed,1);assert.equal(edits.length,1);
});
