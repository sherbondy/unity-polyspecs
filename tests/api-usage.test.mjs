import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {runtimeSource,polyScene} from '../tools/runtime.mjs';
import {decodeUsage,readUsage,validateBits} from '../Playground/Packages/com.polyspecs.bridge/Tools~/api-usage.mjs';
import {verifyUsage,verifyOwner,captureOwner} from '../tools/usage-evidence.mjs';

const id='2f'.repeat(32);
function example(slots=9,driver=null){
    const scene=driver||runInNewContext(runtimeSource+'\npolyScene',{Base64:{encode:b=>Buffer.from(b).toString('base64')}});
    const keys=Array.from({length:slots},(_,i)=>'API::Read'+i+'(Int32)');
    const report={apiUsageId:id,apiUsageSlots:keys,apiReferences:Object.fromEntries(keys.map(k=>[k,'binding'])),methods:3,
        managedMethods:{Runtime:1,Package:2},apiUsageAssemblies:{Package:[1,2],Runtime:[0]},
        emittedDeclarations:{'Game::Call()':[1],'Game::Ignore()':[2]},managedLibraries:{Package:{methods:[1,2]}}};
    const program=[(s,args)=>{s.apiUsage.reach(0);return s.run(1,args);},
        (s,args)=>{s.apiUsage.reach(slots-1);return args[0]*7;},()=>assert.fail('Dead method')];
    const runtime=scene({v:1,nodes:[],types:{},apiUsage:{id,slots,frame:60}},program),lines=[];
    assert.equal(runtime.run(0,[3]),21);assert.equal(runtime.run(0,[2]),14);
    runtime.apiUsage.emit(msg=>lines.push('I 12:34:56.001 [Simulator 4] [Bridge.js:91] [PolySpecs] '+msg));
    return {report,lines,keys};
}
test('the local runtime emits the same multiblock map as the Lens byte API',()=>{
    for(const n of [1,9,3069,3070,3089,9216])assert.deepEqual(example(n,polyScene).lines,example(n).lines);
});
test('usage is disabled by default and program dispatch still works',()=>{
    const state=polyScene({v:1,nodes:[],types:{}},[(_,a)=>a[0]]);
    assert(!state.apiUsage);assert.equal(state.run(0,[43]),43);
});
test('site and method coverage stay separate across calls, virtual targets and private members',()=>{
    const {report,lines,keys}=example(3089);
    const {snapshot,detail}=readUsage(report,lines);
    assert.equal(lines.length,4);
    assert.deepEqual(detail.reached,[keys[0],keys.at(-1)]);
    assert.equal(detail.untouched.length,keys.length-2);
    assert.deepEqual(detail.entered,['Game::Call()']);
    assert.deepEqual(detail.assemblies.Package,{compiled:2,entered:1});
    assert.deepEqual(detail.libraries.Package,detail.assemblies.Package);
    const p={methods:3,usage:{...snapshot,...detail.totals}};
    assert(verifyUsage(p)(1));assert(!verifyUsage(p)(2));
    const symbols=['Game.Hook','Example.Read','Example.Ignore'];
    const dependencyIds=captureOwner(p,report,symbols,{prefix:'Example.',owner:'Package'});
    assert.deepEqual(dependencyIds,[1,2]);
    p.comparison={dependencyIds,dependencyMethods:2};
    assert.equal(verifyOwner(p),1);
    p.comparison.dependencyIds=[2];p.comparison.dependencyMethods=1;
    assert.throws(()=>verifyOwner(p),/No method/);
});
test('damaged logs, out-of-order records, duplicate snapshots and unrelated reports never become evidence',()=>{
    const {report,lines}=example(3301);
    for(const bad of [lines.slice(1),lines.slice(0,-1),[...lines,...lines],
        [lines[0],lines[2],lines[1],lines[3]],[lines[0],lines[1],lines[3]],
        lines.map(l=>l.replace('API bits 0','API bits 1'))])
        assert.throws(()=>readUsage(report,bad));
    const {snapshot}=readUsage(report,lines);
    for(const overrides of [{apiUsageId:'a'.repeat(64)},{methods:2},{apiUsageAssemblies:{Runtime:[0],Package:[0,1]}},
        {emittedDeclarations:{bad:[3]}},{apiReferences:{}}])
        assert.throws(()=>decodeUsage({...report,...overrides},snapshot));
    assert.throws(()=>validateBits('/w==',5,2));
    assert.throws(()=>validateBits('AA',4,4));
    assert.throws(()=>validateBits('AA==',0,9));
});
