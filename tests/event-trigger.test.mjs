import test from 'node:test';
import assert from 'node:assert/strict';
import {play} from '../tools/runtime.mjs';

// Generated with UnityEventTools and real EventTrigger.TriggerEvent objects.
// A parameterless listener invokes a nested List<Entry>.fire which calls two
// native setters, one of which sends a dynamic float back to compiled C#.
function fixture(){
    const {state:s,tick,script}=play('../Validation/Fixtures/events');
    const g=script('SignalReceiver');
    const sample=(x,on=false)=>{s.pointer(x,.5,on);tick()};
    sample(.94);
    return {s,g,sample,driver:s.component(s.find('Pad'),'EventSystems.EventTrigger')};
}

test('EventTrigger routes hover, press, drag, drop, release and nested event constants in generated C#',()=>{
    const {s,g,sample}=fixture();
    sample(.5);sample(.5,true);sample(.52,true);sample(.54,true);sample(.54);sample(.94);
    assert.equal(s.find('Card').sound.pitch,1.25);
    for(const name of ['enters','exits','downs','ups','clicks','begins','ends','drops','changeCount'])assert.equal(g[name],1,name);
    assert.equal(g.drags,2);
    assert.equal(g.value,.625);
    assert.equal(g.staticMeter,.625);
    assert.equal(s.find('Indicator').visible,false);
    assert.equal(g.pointer,0);
});

test('Disabled triggers release event ownership, tracking exit balances drag without a drop or click',()=>{
    const {s,g,driver,sample}=fixture();
    s.call('Behaviour','set_enabled',driver,[0]);
    sample(.5);sample(.5,true);sample(.5);sample(.94);
    assert.equal(g.enters+g.downs+g.clicks,0);
    s.call('Behaviour','set_enabled',driver,[1]);
    sample(.5);sample(.5,true);sample(.52,true);s.ui.reset();
    for(const key of ['enters','exits','downs','ups','begins','ends'])assert.equal(g[key],1,key);
    assert.equal(g.clicks+g.drops+g.changeCount,0);
});

test('Cloned triggers resolve private listener targets, constants and nested objects through the clone map',()=>{
    const {s,g}=fixture();
    const cloned=s.duplicate(g.$node,[]);
    const pad=s.childNodes(cloned).find(n=>n.name==='Pad');
    s.hook(pad,'OnPointerEnter',[{pointerId:2}]);
    s.hook(pad,'OnPointerClick',[{}]);
    const receiver=cloned.scripts[0];
    assert.equal(receiver.pointer,2);
    assert.equal(receiver.value,.625);
    assert.equal(receiver.clicks,1);
    assert.equal(g.clicks,0);assert.equal(g.value,0);
    assert.equal(cloned.sound.pitch,1.25);
    assert.equal(g.$node.sound.pitch,1);
});
