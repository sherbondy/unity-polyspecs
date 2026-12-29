// Recompute an unresolved comparison from both binary payloads.
// Exit nonzero while any field is outside its published tolerance.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {comparisons} from './probe-comparisons.mjs';
import {verifyTrial} from './player-trials.mjs';

export function measureDifference(proof,entry){
    assert(entry&&entry.id===proof.label);
    assert.equal(proof.status,'different');
    for(const key of ['packageSha256','scriptSha256'])assert.match(proof[key],/^[a-f0-9]{64}$/);
    const stages=comparisons.reader(entry.title).inspect(proof);
    const total=stages.reduce((s,d)=>s+d.count,0);
    const missed=stages.reduce((s,d)=>s+d.missed,0);
    assert(missed>0,'Recheck the comparison and move a matching run into the passing set');
    assert.equal(missed,entry.missed,entry.title+' changed. Review all stages before publishing.');
    return {title:entry.title,reason:entry.reason,total,missed,stages:stages.filter(s=>s.missed)};
}

export async function inspectDifference(proof,entry){
    const report=measureDifference(proof,entry);
    await assert.rejects(verifyTrial(proof),/out of range, max absolute difference/);
    return report;
}

async function main(args){
    const show=args.includes('--json');
    const names=new Set(args.filter(s=>s!=='--json').map(s=>s.toLowerCase()));
    const selected=comparisons.open.filter(e=>!names.size||names.has(e.id));
    if(names.size && selected.length!==names.size)
        throw Error('Choose an open comparison from '+comparisons.open.map(e=>e.title).join(', '));
    const reports=[];
    for(const entry of selected){
        const path=new URL('../Validation/observations/'+entry.id+'.json',import.meta.url);
        const result=await inspectDifference(JSON.parse(readFileSync(path)),entry);
        reports.push(result);
        if(show)continue;
        console.log(result.title+' — '+result.missed+' of '+result.total+' outside tolerance. '+entry.reason);
        for(const {stage,first,missed,count} of result.stages){
            console.log('  '+stage+' ('+missed+'/'+count+'), first index '+first.offset+
                ', Unity '+first.player+', Lens '+first.lens);
        }
    }
    if(show)console.log(JSON.stringify(reports,null,2));
    if(reports.some(report=>report.missed))process.exitCode=1;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await main(process.argv.slice(2));
