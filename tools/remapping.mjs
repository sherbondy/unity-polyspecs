// Compare the shipped Input System sample against Unity's own actions,
// captured from a Play Mode test. No Unity sample content ships with the SDK.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {join,relative,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {requireComparison} from './simulator-receipt.mjs';
import {editorOf} from './unity-version.mjs';
import {frameSummary,readFrameLog} from '../Playground/Packages/com.polyspecs.bridge/Tools~/frame-times.mjs';

const projectRoot=fileURLToPath(new URL('../',import.meta.url));
const file=name=>readFileSync(resolve(projectRoot,name));
const digest=body=>createHash('sha256').update(body).digest('hex');
const sample={package:'com.unity.inputsystem',version:'6.7.0',
    files:77,hash:'d4656d9d18e1bbb9c2a5aaba957da97f80710307b0da4b7934b138ba64c55ff6'};
function inventory(root){
    const paths=readdirSync(root,{recursive:true,withFileTypes:true}).filter(x=>x.isFile()&&!x.name.startsWith('.')&&!x.name.endsWith('.meta'))
        .map(x=>relative(root,join(x.parentPath,x.name)).replaceAll('\\','/')).sort();
    return {files:paths.length,hash:digest(paths.map(name=>name+' '+digest(readFileSync(join(root,name)))).join('\n'))};
}

const rebind={
    label:'remapping',application:'rebinding',reference:'Validation/remapping.json',
    trace:'Validation/Interop/RebindingGameplayTrace.js',end:'Remap finished',frame:180,
    checks:['Validation/RemappingTests/RemappingChecks.cs','Validation/RemappingTests/RemappingTests.asmdef','Validation/Editor/RemapTrials.cs']
};
const parameters={
    label:'parameters',application:'parameters',reference:'Validation/parameters.json',
    trace:'Validation/Interop/InputValueTrace.js',end:'Parameter survey finished',frame:166,
    checks:['Validation/Runtime/InputValueProbe.cs','Validation/Editor/InputValueTrial.cs']
};
const filesOf=t=>Object.fromEntries([t.reference,t.trace,...t.checks].map(f=>[f,digest(file(f))]));
function reference(t){
    const r=JSON.parse(file(t.reference));
    assert.equal(r.unity,editorOf());
    if(t===parameters){
        assert(Number.isSafeInteger(r.checks)&&r.checks>=70);
        assert.equal(r.values.split('|').length,r.checks+1);
        return {checks:r.checks,values:r.values};
    }
    const {frames}=r;
    const names='play move menu nav-slider nav-value nav-fire fire-wait wrong-device fire-bound up down left right move-bound reset load cancel-wait cancel resume shot release old-key new-key defaults original';
    assert.deepEqual(frames.map(x=>x.step),names.split(' '));
    const at=key=>frames.find(x=>x.step===key);
    assert.equal(at('wrong-device').overlay,true);
    assert.equal(at('wrong-device').firePath,'<Mouse>/leftButton');
    assert.equal(at('fire-bound').firePath,'<Keyboard>/f');
    assert.equal(at('move-bound').moveDisplay,'I/J/K/L');
    assert.equal(at('reset').moveDisplay,'W/A/S/D');
    assert.equal(at('cancel').moveDisplay,at('load').moveDisplay);
    assert.equal(at('cancel').firePath,at('fire-bound').firePath);
    assert(at('shot').firing&&at('shot').shot&&!at('release').firing);
    assert.deepEqual(frames.filter(x=>x.resetNotifications||x.resetRefreshes)
        .map(x=>[x.step,x.resetNotifications,x.resetRefreshes]),[['reset',12,117]]);
    assert.equal(at('old-key').y,0);
    assert.equal(at('new-key').x,1000);
    assert.equal(at('defaults').firePath,at('play').firePath);
    assert.equal(at('original').x,1000);
    assert.deepEqual(frames.filter(x=>x.focus||x.sliderValue).map(x=>[x.step,x.focus,x.sliderValue]),[
        ['menu','MoveRebind/TriggerRebindButton',1000],
        ['nav-slider','Sensitivity/Slider',1000],
        ['nav-value','Sensitivity/Slider',1200],
        ['nav-fire','InteractRebind/TriggerRebindButton',1200]
    ]);
    assert(frames.every(x=>x.level===1&&x.menu===x.uiEnabled&&x.menu!==x.gameplayEnabled));
    return {frames};
}
function verify(t,proof){
    requireComparison(proof,t.label,t.application);
    assert.equal(proof.unity,editorOf());
    const c=proof.comparison;
    assert.equal(c.hardware,false);
    assert.equal(c.package,sample.package);
    assert.equal(c.version,sample.version);
    assert.deepEqual(c.sources,filesOf(t));
    assert.deepEqual(c.observed,reference(t));
    if(t===rebind)assert.deepEqual(c.original,{files:sample.files,hash:sample.hash});
    if(t===rebind)assert.deepEqual(c.scene,{actions:10,litParts:54,litMaterials:4});
    assert.equal(c.clock,'ns');
    assert.equal(c.entries.length,t.frame-1);
    assert(c.entries.every(e=>e.length===2&&e.every(Number.isSafeInteger)&&e[0]>0&&e[1]>=0&&e[1]<=e[0]));
    const log={clock:c.clock,source:'Simulator',entries:c.entries};
    assert.deepEqual(c.full,frameSummary(log));
    assert.deepEqual(c.play,frameSummary(log,{skip:24}));
    return proof;
}
export const verifyRemapping=(p=JSON.parse(file('Validation/simulator/remapping.json')))=>verify(rebind,p);
export const verifyInputValues=(p=JSON.parse(file('Validation/simulator/parameters.json')))=>verify(parameters,p);

export function captureRemapping(prints,proof,project){
    const t=proof.label==='remapping'?rebind:parameters;
    const lab=resolve(project,'../../..');
    const lock=JSON.parse(readFileSync(join(lab,'Packages/packages-lock.json'))).dependencies;
    assert.equal(lock[sample.package].version,sample.version);
    const code=readFileSync(join(project,'Assets/Bridge.js'),'utf8');
    assert(code.includes(file(t.trace).toString()));
    assert.equal(digest(code),proof.scriptSha256);
    const end='[PolySpecs] '+t.end;
    const limit=prints.findIndex(s=>s.includes(end));
    assert(limit>0&&prints.filter(s=>s.includes(end)).length===1);
    const before=prints.slice(0,limit);
    const rows=label=>{
        const tag='[PolySpecs] '+label+' ';
        return before.filter(s=>s.includes(tag)).map(s=>JSON.parse(s.slice(s.indexOf(tag)+tag.length)));
    };
    const {clock,entries}=readFrameLog(before,{simulator:true});
    const run={clock,entries,source:'Simulator'};
    const c=proof.comparison={hardware:false,package:sample.package,version:sample.version,sources:filesOf(t),
        clock,entries,full:frameSummary(run),play:frameSummary(run,{skip:24})};
    if(t===rebind){
        const scene=JSON.parse(readFileSync(resolve(project,'../scene.json')));
        const active=scene.nodes.flatMap(n=>n.scripts||[]).map(b=>b.type);
        const prefix='InputSystem.Samples.RebindUI.';
        for(const type of ['RebindUIGameManager','RebindActionUI','RebindSaveLoad','PlayerController'])
            assert(active.includes(prefix+type),type);
        const modules=scene.nodes.filter(n=>n.moduleInput);
        assert.equal(modules.length,1);
        const prefixShader='Samples/RebindingUI/SimpleLit';
        assert.equal(scene.forwardShaders[prefixShader],true);
        const parts=scene.nodes.flatMap(n=>n.parts||[]).filter(p=>scene.materialDefaults[p.materialId]?.shader===prefixShader);
        assert(scene.forward&&parts.every(p=>p.lit&&p.roughness===.5&&p.color.length===4));
        assert(parts.some(p=>p.metallic>.49)&&parts.some(p=>p.metallic===0));
        c.scene={actions:Object.keys(modules[0].moduleInput.bindings).length,
            litParts:parts.length,litMaterials:new Set(parts.map(p=>p.materialId)).size};
        c.original=inventory(join(lab,'Assets/Samples/Input System',sample.version,'Rebinding UI'));
        assert.deepEqual(readFileSync(join(lab,'Builds/Captures/remapping.json')),file(t.reference));
        c.observed={frames:rows('Remap step')};
    }else{
        const result=rows('Input values');
        assert.equal(result.length,1);
        const [[checks,values]]=result;
        assert.deepEqual(JSON.parse(readFileSync(resolve(project,'../reference.json'))),JSON.parse(file(t.reference)));
        c.observed={checks,values};
    }
    verify(t,proof);
}
