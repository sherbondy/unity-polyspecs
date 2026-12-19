// These independent samples exercise real compiled library code. The
// precompiled portable UI fixtures are kept solely for format regression.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {decodeUsage,validateBits} from '../Playground/Packages/com.polyspecs.bridge/Tools~/api-usage.mjs';
import {editorOf} from './unity-version.mjs';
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
// A namespace may span several player assemblies. Match the observer
// against every symbol in the namespace, then use the compiler's ownership
// table and the actual entry bits for the library totals.
export function verifyOwners(proof){
    const {methods,managed:m,usage}=proof;
    assert.equal(usage.methods,methods);
    const marked=validateBits(usage.bits,usage.slots,methods);
    const {namespace,ids,neighbors}=m;
    assert.equal(namespace.name,'TMPro');
    const group=new Set(ids);
    assert.equal(ids.length,group.size);
    assert.equal(ids.length,m.compiled);
    const valid=i=>Number.isSafeInteger(i)&&i>=0&&i<methods;
    assert(ids.every(valid));
    const wasEntered=i=>marked(usage.slots+i);
    assert.equal(m.entered,ids.filter(wasEntered).length);
    assert(m.entered>=Object.keys(m.calls).length&&m.entered<=m.compiled);
    assert(m.entered<=usage.entered);
    for(const {index,owner,symbol} of neighbors){
        assert(valid(index)&&!group.has(index)&&owner&&owner!==m.assembly&&symbol.startsWith('TMPro.'));
        group.add(index);
    }
    assert.equal(namespace.compiled,group.size);
    // The method observer reports once before the last assertion.
    // Snapshot time is different for each test.
    assert(Number.isSafeInteger(namespace.entered)&&namespace.entered>=Object.keys(m.calls).length&&namespace.entered<=namespace.compiled);
}
const resolveControl=id=>id.startsWith('ui-')?id.slice(3):id;
export function verifyControls(id,proof){
    const name=resolveControl(id),c=cases[name];
    assert(c);
    requireComparison(proof,id,name);
    if(id!==name){
        assert.equal(proof.unity,editorOf());
        assert.equal(proof.managed.ugui,'2.7.0');
        verifyOwners(proof);
    }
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
export function readManagedEntries(lines,parent,report,trace,proof){
    const prefix='Compiled controls ';
    const marker=lines.filter(v=>v.startsWith(prefix));
    assert.equal(marker.length,1);
    const {compiled,entered,calls}=JSON.parse(marker[0].slice(prefix.length));
    const assembly='Unity.TextMeshPro';
    const scene=JSON.parse(readFileSync(join(parent,'scene.json')));
    assert.equal(compiled,scene.symbols.filter(n=>n.startsWith('TMPro.')).length);
    const ids=report.apiUsageAssemblies[assembly];
    assert.equal(ids.length,report.managedMethods[assembly]);
    const neighbors=[];
    for(const [owner,group] of Object.entries(report.apiUsageAssemblies)){
        for(const index of group){
            const symbol=scene.symbols[index];
            if(owner===assembly)assert(symbol.startsWith('TMPro.'),symbol);
            else if(symbol.startsWith('TMPro.'))neighbors.push({index,owner,symbol});
        }
    }
    assert.equal(compiled,ids.length+neighbors.length);
    const count=decodeUsage(report,proof.usage).assemblies[assembly];
    const details={namespace:{name:'TMPro',compiled,entered},ids,neighbors};
    const api=Object.entries(report.apiReferences).filter(([key])=>key.startsWith('TMPro.'));
    assert(api.length&&api.every(([,source])=>source==='managed'||source==='field'));
    for(const name of Object.keys(calls)){
        const signature='TMPro.'+name.replace('.','::')+'(';
        const symbol='TMPro.'+name;
        assert(ids.some(i=>scene.symbols[i]===symbol),symbol);
        // Public declarations appear in the API inventory. Private callbacks
        // instead have an exact managed call site, including their parameters.
        const direct=Object.entries(report.callSites).filter(([key])=>key.startsWith(symbol+'('));
        const declared=api.filter(([key])=>key.startsWith(signature));
        const id=scene.types['TMPro.'+name.slice(0,name.lastIndexOf('.'))]?.[name.slice(name.lastIndexOf('.')+1)];
        const message=Number.isSafeInteger(id)&&scene.symbols[id]===symbol;
        assert(declared.length+direct.length>0||message,signature);
        assert([...direct,...declared].every(([,state])=>state==='managed'),signature);
    }
    const js=readFileSync(join(parent,'Project','Assets','Bridge.js'),'utf8');
    const observer=readFileSync('Validation/Interop/ManagedEntries.js','utf8');
    assert(js.includes(observer+'\n'+readFileSync(trace,'utf8')));
    if(proof.label.startsWith('ui-')||proof.label==='badge')return {...count,calls,assembly,...details};
    assert.equal(compiled,report.managedMethods[assembly]);
    return {compiled,entered,calls,assembly};
}
export function captureControls(lines,proof,parent,report){
    const id=proof.label,c=cases[resolveControl(id)];
    const entries=readManagedEntries(lines,parent,report,'Validation/Interop/'+c.name+'Trace.js',proof);
    const files=sources(c);
    const modern=id!==resolveControl(id);
    const lab=resolve(parent,'../../..');
    const source=join(lab,'Assets',modern?'BridgeChecks/Runtime':'ManagedUiChecks');
    for(const script of c.scripts)
        assert.equal(hash(join(source,script+'.cs')),
            files['Playground/Assets/BridgeChecks/Runtime/'+script+'.cs']);
    proof.managed={...entries,files};
    if(modern){
        const lock=JSON.parse(readFileSync(join(lab,'Packages/packages-lock.json'))).dependencies;
        proof.managed.ugui=lock['com.unity.ugui'].version;
    }
    verifyControls(id,proof);
}
