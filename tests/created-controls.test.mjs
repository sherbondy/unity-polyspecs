import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene} from '../tools/runtime.mjs';
import {verifyForms} from '../tools/forms-evidence.mjs';
import {verifyUsage} from '../tools/usage-evidence.mjs';

test('signed runtime-created fields match Unity validation, event identity, drag and keyboard edits',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/replay-forms.json'));
    verifyUsage(proof);
    assert.equal(verifyForms(proof),0);
    for(const side of ['reference','simulator']){
        const altered=structuredClone(proof);
        const b=Buffer.from(altered.comparison[side],'base64');
        b.writeFloatLE(0,476*4);
        altered.comparison[side]=b.toString('base64');
        assert.throws(()=>verifyForms(altered));
    }
});

function rig(){
    const sessions=[];
    const s=polyScene({v:1,ui:true,keyboard:true,layout:true,canvasApi:true,graphicMeshes:true,
        meshes:true,pictures:true,scroll:true,typography:true,choices:true,
        types:{$factory:{}},nodes:[{id:1},{id:2},{id:3},{id:4}]},[],{
        keyboard(req){
            const k={req,updates:[],closes:0};
            sessions.push(k);
            return {close(){k.closes++},update(...v){k.updates.push(v)}};
        }
    });
    const add=(id,type)=>s.call('GameObject','AddComponent',s.map[id].components.GameObject,[],type);
    const call=(o,name,...args)=>s.call(o.$type,name,o,args);
    const input=add(1,'UI.InputField'),text=add(2,'UI.Text'),label=text.$node;
    const execute=(name,...args)=>call(input,name,...args);
    execute('set_textComponent',text);
    execute('set_text','Coral');
    return {s,add,call,execute,input,label,sessions,tick:()=>s.tick(1/60)};
}

test('new components retain independent events when combined, cloned or reassigned',()=>{
    const {s,add,call}=rig();
    const slider=add(3,'UI.Slider');
    const original=call(slider,'get_onValueChanged');
    let a=0,b=0;
    s.listen(original,'AddListener',[{$nativeDelegate:v=>a+=v}]);
    const view=add(3,'UI.ScrollRect');
    assert.equal(call(view,'get_viewport'),null);
    const group=add(3,'UI.ToggleGroup');
    assert.equal(call(group,'get_allowSwitchOff'),0);
    const fresh=s.call('Events.UnityEvent`1','.ctor',null,[]);
    s.listen(fresh,'AddListener',[{$nativeDelegate:v=>b+=v}]);
    call(slider,'set_value',.25);
    call(slider,'set_onValueChanged',fresh);
    call(slider,'set_value',.5);
    assert.equal(call(slider,'get_onValueChanged'),fresh);
    s.listen(original,'Invoke',[.75]);
    assert.deepEqual([a,b],[1,.5]);
    const copy=s.duplicate(slider.$node,[]);
    assert.equal(copy.control.value,.5);
    assert.equal(copy.scroll.viewport,copy.id);
    call(copy.control,'set_value',.75);
    assert.deepEqual([a,b],[1,.5]);
    assert.equal(add(3,'UI.Button'),null);
});

test('a field exposes its own keyboard handle and retires it on submit or cancellation',()=>{
    const {s,execute,call,label,sessions,tick}=rig();
    execute('set_inputType',2);
    execute('set_keyboardType',4);
    execute('ActivateInputField');
    const k=execute('get_touchScreenKeyboard');
    assert.equal(k.$type,'TouchScreenKeyboard');
    assert.equal(call(k,'get_active'),1);
    assert.equal(sessions[0].req.layout,'Pin');
    call(k,'set_text','6789');
    call(k,'set_selection',{start:1,length:2});
    tick();
    assert.equal(label.label.text,'****');
    assert.equal(execute('get_text'),'6789');
    assert.equal(execute('get_selectionAnchorPosition'),1);
    assert.equal(execute('get_selectionFocusPosition'),3);
    assert.equal(s.call('Input','get_inputString',null,[]),'');
    sessions[0].req.dismiss();tick();
    assert.equal(call(k,'get_wasCanceled'),1);
    assert.equal(execute('get_wasCanceled'),1);
    assert.equal(execute('get_text'),'Coral');
    assert.equal(execute('get_touchScreenKeyboard'),null);
    execute('ActivateInputField');
    const next=execute('get_touchScreenKeyboard');
    sessions[0].req.change('stale');
    sessions[1].req.change('2810');
    sessions[1].req.submit();sessions[1].req.dismiss();
    tick();
    assert.equal(execute('get_text'),'2810');
    assert.equal(execute('get_wasCanceled'),0);
    assert.equal(call(next,'get_status'),1);
    assert.equal(sessions[1].closes,1);
});

test('caret and selection are clipped to the label and do not create extra raycast targets',()=>{
    const {s,execute,label}=rig();
    const count=s.nodes.length;
    execute('ActivateInputField');s.ui.refresh();
    assert.equal(label.ui.editing.picture.indices.length,6);
    assert.equal(label.ui.editing.color.a,Math.fround(192/255));
    execute('set_caretWidth',3);
    execute('set_caretPosition',2);
    s.ui.refresh();
    const {vertices}=label.ui.editing.picture;
    assert.equal(vertices[16]-vertices[0],3);
    assert.equal(s.nodes.length,count);
    const original=label.ui.editing;
    s.ui.refresh();
    assert.equal(label.ui.editing,original);
    s.time.unscaledTime+=.8;s.ui.refresh();
    assert.equal(label.ui.editing,null);
    execute('set_caretBlinkRate',0);s.ui.refresh();
    assert.equal(label.ui.editing,original);
    execute('DeactivateInputField');s.ui.refresh();
    assert.equal(label.ui.editing,null);
});
