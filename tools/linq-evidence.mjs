// The denominator is the sorted public overload inventory from the actual
// player profile, including every nullable and decimal specialization.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {componentEvidence} from './component-evidence.mjs';
import {readEntries} from './library-evidence.mjs';
import {verifyUsage} from './usage-evidence.mjs';

const profile='12a408f27a1e8c883d1d5fb723a23b88996b289d0342921e31241022346563cc';
const fingerprint=names=>createHash('sha256').update([...names].sort().join('\n')+'\n').digest('hex');
const evidence=componentEvidence({
    name:'Linq',id:'linq',test:'Queries',checks:46,count:422,tolerance:0,
    clientDir:'UnsafeLab',testsDir:'UnsafeChecks',
    assets:['Assemblies/UnsafeLab/PolySpecs.UnsafeLab.asmdef','Assemblies/UnsafeChecks/PolySpecs.UnsafeChecks.asmdef'],
    assetDirs:['UnsafeLab','UnsafeChecks'],
    validate(q,actual,proof){
        assert.deepEqual(q.slice(0,4),[2,7,12,3]);
        const rows=proof.overloads;
        assert.equal(Object.keys(rows).length,181);
        assert.equal(fingerprint(Object.keys(rows)),profile);
        const unique=new Set(),hit=verifyUsage(proof);
        for(const [name,entries] of Object.entries(rows)){
            assert(entries.length>0&&entries.some(([,n])=>n>0),'Never called '+name);
            for(const [id,n] of entries){
                assert(Number.isInteger(id)&&id>=0&&id<proof.methods&&!unique.has(id));
                assert(Number.isSafeInteger(n)&&n>=0);
                assert.equal(hit(id),n>0,'Observed LINQ signature and entry counter differ');
                unique.add(id);
            }
        }
    }
});

export function captureLinq(lines,proof,folder){
    const report=JSON.parse(readFileSync(join(folder,'..','report.json')));
    assert.equal(report.sha256,proof.packageSha256);
    assert.equal(report.methods,proof.methods);
    const names=readFileSync('.work/SampleLab/Builds/api-SampleLab.tsv','utf8').split(/\r?\n/).filter(
        row=>row.startsWith('M\tnetstandard\tSystem.Linq\tSystem.Linq.Enumerable\t')
    ).map(row=>'System.Linq.Enumerable::'+row.split('\t')[4]);
    assert.equal(fingerprint(names),profile);
    const entries=readEntries(lines,proof);
    proof.overloads={};
    for(const name of names.sort()){
        assert.equal(report.apiReferences[name],'managed',name);
        proof.overloads[name]=report.emittedDeclarations[name].map(i=>[i,entries[i]]);
    }
    evidence.capture(lines,proof,folder);
}
export const verifyLinq=evidence.verify;
