import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene} from '../tools/runtime.mjs';
import {verifyShortcut} from '../tools/shortcut.mjs';

const type='InputSystem.InputAction';
const button='<Gamepad>/buttonSouth',trigger='<Gamepad>/leftTrigger';
function setup(specs,ranked=true){
    const map=specs.length;
    const entries=specs.map(({kind=1,priority=0,owner=0,bindings=[{path:button}]},i)=>({
        type:'action',name:'Test'+i,kind,priority,bindings,map:map+owner}));
    const input=[...entries,...[0,1,2].map((k,i)=>({
        type:'map',name:'Map'+i,actions:entries.flatMap((a,j)=>a.map===map+k?[j]:[])})),
        {type:'asset',maps:[map,map+1]}];
    const inputSettings={shortcutKeysUseActionPriority:ranked,shortcutKeysConsumeInput:true};
    const s=polyScene({v:1,input,inputSettings,nodes:[]},[]);
    s.actions.setGamepad({layout:'Gamepad'});
    const items=entries.map((_,i)=>s.actions.at(i));
    const call=(i,name,...args)=>s.actions.call(type,name,items[i],args);
    for(let i=0;i<items.length;i++)call(i,'Enable');
    const frame=(values={})=>{
        s.actions.setGamepad({layout:'Gamepad',...values});
        s.tick(.02);
        return items.map((_,i)=>call(i,'WasPerformedThisFrame'));
    };
    frame();
    return {s,items,call,frame};
}

test('shared assets resolve priority across maps, independent maps keep their events and ties survive',()=>{
    const {frame,call}=setup([{priority:1},{priority:2,owner:1},{priority:2},{owner:2}]);
    assert.deepEqual(frame({buttonSouth:true}),[0,1,1,1]);
    assert.deepEqual(frame({buttonSouth:true}),[0,0,0,0]);
    frame();
    call(0,'set_Priority',3);
    assert.deepEqual(frame({buttonSouth:true}),[1,0,0,1]);
    frame();
    call(0,'Disable');
    call(2,'set_Priority',0);
    assert.deepEqual(frame({buttonSouth:true}),[0,1,0,1]);
});

test('a series of consumed analog changes stays silent through a held frame',()=>{
    const spec={kind:0,bindings:[{path:trigger}]};
    const {frame,call}=setup([spec,{...spec,priority:5}]);
    for(const level of [.25,.5,.75,.88,.93]){
        assert.deepEqual(frame({leftTrigger:level}),[0,1]);
        assert.equal(call(0,'get_phase'),1);
        assert.equal(call(0,'GetControlMagnitude'),0);
    }
    call(1,'Disable');
    assert.deepEqual(frame({leftTrigger:.93}),[0,0]);
    assert.deepEqual(frame({leftTrigger:.94}),[1,0]);
});

test('a consumed button does not suppress another binding on the same action',()=>{
    const {frame}=setup([{bindings:[{path:button},{path:'<Gamepad>/buttonWest'}]},{priority:3}]);
    assert.deepEqual(frame({buttonSouth:true}),[0,1]);
    assert.deepEqual(frame({buttonSouth:true,buttonWest:true}),[1,0]);
});

test('compare every phase, value, setting and listener count with Unity Play Mode',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/shortcut.json'));
    verifyShortcut(proof);
    const altered=structuredClone(proof);
    const rows=Buffer.from(altered.comparison.simulator,'base64');
    rows.writeFloatLE(7,4*136*13+4);
    altered.comparison.simulator=rows.toString('base64');
    assert.throws(()=>verifyShortcut(altered));
});
