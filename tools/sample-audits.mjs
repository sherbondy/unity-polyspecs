// Publish counts only. Keep project paths, client recordings, scenes,
// scripts and issue text inside the local checkout.
import {readFileSync,writeFileSync} from 'node:fs';
import {matchingPipeline} from './unity-version.mjs';
import {checkRows,installedSDK,verifySamples} from './sample-checks.mjs';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const load=(folder,name='results.json')=>JSON.parse(readFileSync(join(folder,name),'utf8'));
const target='Validation/sample-audits.json';
const [xr,gem,harvest,flag]=process.argv.slice(2);
const sdk=installedSDK(),rows=[],pipelines=[];
function survey(path){
    const report=load(path);
    assert.deepEqual(report.sdk,sdk,'Repeat the analysis with the current SDK and bindings');
    assert.match(report.unity,/^\d+\.\d+\.\d+[abfp]\d+$/);
    return report;
}
function add(sample,scene,item,missing,issues){
    const tally=list=>{
        const counts={};
        for(const {code} of list){
            assert.match(code,/^PS\d{3}$/);
            counts[code]=(counts[code]||0)+1;
        }
        return Object.fromEntries(Object.entries(counts).sort());
    };
    const {objects,methods,errors,warnings}=item;
    const diagnostics=tally(issues);
    const failures=tally(issues.filter(i=>i.severity==='error'));
    assert.deepEqual(diagnostics,item.diagnostics,scene);
    assert.equal(issues.filter(i=>i.severity==='warning').length,warnings,scene);
    rows.push({sample,scene,missing,objects,methods,errors,warnings,diagnostics,failures});
    console.log(sample,scene,errors,warnings);
}
function collect(){
    if(!xr||gem!=='--xr'&&!harvest||flag&&flag!=='--write')
        throw Error('Usage: node tools/sample-audits.mjs <XR survey> --xr | <XR survey> <Gem survey> <Harvest survey> [--write] | --check');
    const rigs=survey(xr),unity=rigs.unity;
    for(const entry of rigs.results){
        const [product,version,scene]=entry.project.split('/');
        assert(/^[a-zA-Z ]+$/.test(scene));
        const file=load(xr,scene+'.json');
        assert.deepEqual(file.result,entry);
        add(product+' '+version,scene,entry,entry.missing,file.issues);
    }
    checkRows(rows,true);
    if(gem==='--xr')return;
    for(const [dir,name] of [[gem,'Gem Hunter Match'],[harvest,'Happy Harvest']]){
        const project=survey(dir);
        assert.equal(project.unity,unity);
        pipelines.push(project.urp);
        for(const level of project.results){
            assert(/^\w+$/.test(level.scene));
            const matches=level.reports.filter(q=>q.mode==='Standalone');
            assert.equal(matches.length,1,level.scene);
            const file=load(dir,level.scene+'-Standalone.json');
            if(name==='Happy Harvest'&&level.scene==='Farm_Outdoor'&&level.missing===1){
                const failures=file.issues.filter(i=>i.severity==='error');
                assert.equal(failures.length,1);
                assert.equal(failures[0].code,'PS200');
                assert.equal(failures[0].path,'CM vcam1/cm');
            }
            add(name,level.scene,matches[0],level.missing,file.issues);
        }
    }
    const urp=matchingPipeline(unity,pipelines);
    const summary={unity,...sdk,mode:'Standalone',urp,
        scope:'Edit Mode analysis on a clean scene. Counts include repeated diagnostics. An error-free analysis alone cannot verify playability.',rows};
    verifySamples(summary);
    if(flag==='--write')writeFileSync(target,JSON.stringify(summary,null,2)+'\n');
}
if(xr==='--check')verifySamples(JSON.parse(readFileSync(target,'utf8')));
else collect();
