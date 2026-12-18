// Publish counts only. Private sample paths, diagnostics, user recordings,
// Unity scenes, asset payloads and scripts must stay in the local checkout.
import {readFileSync,writeFileSync} from 'node:fs';
import {matchingPipeline} from './unity-version.mjs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const [xr,gem,harvest]=process.argv.slice(2);
if(!harvest)throw Error('Usage: node tools/sample-audits.mjs <XR survey directory> <Gem survey directory> <Harvest survey directory> [--write]');
const load=(folder,name='results.json')=>JSON.parse(readFileSync(join(folder,name),'utf8'));
const examples=['HandVisualizer','Gestures','Starter Assets','Hands Interaction Demo','World Space UI','Spatial Keyboard'];
const rigs=load(xr),rows=[],pipelines=[];
const unity=rigs.unity;
const release=load('Playground/Packages/com.polyspecs.bridge','package.json').version;
assert.match(unity,/^\d+\.\d+\.\d+[abfp]\d+$/);
assert.equal(rigs.results.length,6);
function add(sample,scene,item,missing){
    const stats={sample,scene,missing,objects:item.objects,methods:item.methods,errors:item.errors,warnings:item.warnings};
    for(const n of [missing,item.objects,item.methods,item.errors,item.warnings])assert(Number.isSafeInteger(n)&&n>=0);
    assert(!item.diagnostics.PS154,'Missing VFX frames for '+scene+'. Run BakeSamples2D before the audit.');
    stats.diagnostics=Object.fromEntries(Object.entries(item.diagnostics).sort().map(([k,v])=>{
        assert(/^PS\d{3}$/.test(k)&&Number.isInteger(v)&&v>0);return [k,v];
    }));
    assert.equal(Object.values(stats.diagnostics).reduce((a,n)=>a+n,0),stats.errors+stats.warnings);
    rows.push(stats);
    console.log(sample,scene,stats.errors,stats.warnings);
}
for(const entry of rigs.results){
    const [product,version,scene]=entry.project.split('/');
    assert(examples.includes(scene));
    assert(product==='XR Hands'&&version==='1.10.0'||product==='XR Interaction Toolkit'&&version==='3.7.0');
    add(product+' '+version,scene,entry,entry.missing);
}
for(const [dir,name,scenes] of [[gem,'Gem Hunter Match',['Init','Main','Level1','Level2','Level3']],
                              [harvest,'Happy Harvest',['Loader','MainMenu','Farm_Outdoor','House_Interior']]]){
    const project=load(dir);
    assert.equal(project.unity,unity);
    pipelines.push(project.urp);
    assert.deepEqual(project.results.map(i=>i.scene).sort(),scenes.sort());
    for(const level of project.results)add(name,level.scene,level.reports.find(q=>q.mode==='Standalone'),level.missing);
}
const urp=matchingPipeline(unity,pipelines);
const summary={unity,release,mode:'Standalone',urp,scope:'Edit Mode analysis on a clean scene. Counts include repeated diagnostics. An error-free analysis alone cannot verify playability.',rows};
if(process.argv.includes('--write'))writeFileSync('Validation/sample-audits.json',JSON.stringify(summary,null,2)+'\n');
