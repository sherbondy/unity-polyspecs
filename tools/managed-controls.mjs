// These independent samples exercise real compiled library code. The
// precompiled portable UI fixtures are kept solely for format regression.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {requireComparison} from './simulator-receipt.mjs';

const cases={
    selection:{
        name:'Selection',scripts:['SelectionProbe','SelectionFixture'],
        marker:'Navigation, selection events and silent field updates PASS',
        exact:{'TMP_InputField.set_text':1,'TMP_InputField.SetTextWithoutNotify':1},
        required:'TMP_InputField.get_text'
    },
    keycaps:{
        name:'Key',scripts:['KeyProbe','KeyButton'],
        marker:'Derived buttons, text selection, icon and pooled events PASS',
        exact:{'TMP_InputField.set_text':3,'TMP_InputField.get_stringPosition':2,'TMP_InputField.set_stringPosition':3}
    },
    choices:{
        name:'Choice',scripts:['ChoiceProbe','ChoiceSetup'],
        marker:'Toggle groups and two authored dropdowns with ray and poke PASS',
        exact:{'TMP_Dropdown.Show':4,'TMP_Dropdown.Hide':4,'TMP_Dropdown.OnSelectItem':3},
        required:'TMP_Dropdown.RefreshShownValue'
    }
};
const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
function sources({name,scripts}){
    const files=['Validation/Editor/'+name+'Trials.cs','Validation/Interop/ManagedEntries.js',
        'Validation/Interop/'+name+'Trace.js',...scripts.map(n=>'Playground/Assets/BridgeChecks/Runtime/'+n+'.cs')];
    return Object.fromEntries(files.map(file=>[file,hash(file)]));
}
export function verifyControls(id,proof){
    const c=cases[id];
    assert(c);
    requireComparison(proof,id,id);
    assert.equal(proof.checkpoints.filter(v=>v===c.marker).length,1);
    const {compiled,entered,calls,assembly,files}=proof.managed;
    assert.equal(assembly,'Unity.TextMeshPro');
    assert.deepEqual(files,sources(c));
    assert(Number.isSafeInteger(compiled)&&compiled>0&&compiled<=proof.methods);
    assert(Number.isSafeInteger(entered)&&entered>=Object.keys(calls).length&&entered<=compiled);
    for(const [method,count] of Object.entries(c.exact))assert.equal(calls[method],count,method);
    if(c.required)assert(Number.isSafeInteger(calls[c.required])&&calls[c.required]>0,c.required);
    assert.equal(Object.keys(calls).length,Object.keys(c.exact).length+Number(!!c.required));
    return proof.managed;
}
export function captureControls(lines,proof,parent,report){
    const prefix='Compiled controls ',id=proof.label,c=cases[id];
    const marker=lines.filter(v=>v.startsWith(prefix));
    assert.equal(marker.length,1);
    const {compiled,entered,calls}=JSON.parse(marker[0].slice(prefix.length));
    const assembly='Unity.TextMeshPro';
    assert.equal(compiled,report.managedMethods[assembly]);
    const scene=JSON.parse(readFileSync(join(parent,'scene.json')));
    assert.equal(compiled,scene.symbols.filter(n=>n.startsWith('TMPro.')).length);
    const api=Object.entries(report.apiReferences).filter(([key])=>key.startsWith('TMPro.'));
    assert(api.length&&api.every(([,source])=>source==='managed'||source==='field'));
    for(const name of Object.keys(calls)){
        const signature='TMPro.'+name.replace('.','::')+'(';
        const symbol='TMPro.'+name;
        assert(scene.symbols.includes(symbol),symbol);
        // Public declarations appear in the API inventory. Private callbacks
        // instead have an exact managed call site, including their parameters.
        const direct=Object.entries(report.callSites).filter(([key])=>key.startsWith(symbol+'('));
        const declared=api.filter(([key])=>key.startsWith(signature));
        assert(declared.length+direct.length>0&&[...direct,...declared].every(([,state])=>state==='managed'),signature);
    }
    const js=readFileSync(join(parent,'Project','Assets','Bridge.js'),'utf8');
    const observer=readFileSync('Validation/Interop/ManagedEntries.js','utf8');
    assert(js.includes(observer+'\n'+readFileSync('Validation/Interop/'+c.name+'Trace.js','utf8')));
    const files=sources(c);
    for(const script of c.scripts)
        assert.equal(hash('.work/SampleLab/Assets/ManagedUiChecks/'+script+'.cs'),
            files['Playground/Assets/BridgeChecks/Runtime/'+script+'.cs']);
    proof.managed={compiled,entered,calls,assembly,files};
    verifyControls(id,proof);
}
