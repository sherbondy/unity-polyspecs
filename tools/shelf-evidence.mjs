import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {componentEvidence} from './component-evidence.mjs';

const setup='Validation/Editor/ShelfSetupTrials.cs';
const hash=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const values=Array(49).fill(1);
for(const [i,n] of [[8,3],[10,0],[13,2],[15,2],[21,7],[22,7],[23,3],[26,6],[28,3],
                    [37,12],[40,0],[43,2],[46,4],[48,3]])values[i]=n;

const shelf=componentEvidence({
    name:'Shelf',id:'shelf',test:'LabelsAndLifetime',count:49,checks:34,tolerance:0,localBuild:true,
    clientDir:'AddressLab',testsDir:'AddressTests',
    assets:['Runtime/PolySpecs.AddressLab.asmdef','PlayMode/PolySpecs.AddressTests.asmdef'],
    assetDirs:['AddressLab','AddressTests'],
    validate(reference,simulator,proof){
        assert.equal(proof.unity,'6000.7.1f1');
        assert.deepEqual(proof.catalog,{version:'4.2.0',source:hash(setup),assets:5,red:2,blue:2,routes:2});
        assert(!proof.diagnostics.includes('PS199'));
        assert.deepEqual(reference,values);
        assert.deepEqual(simulator,values);
    }
});
export const verifyShelf=shelf.verify;
export function captureShelf(lines,proof,folder){
    const doc=JSON.parse(readFileSync(join(folder,'../scene.json')));
    const entries=doc.addresses;
    const number=key=>entries.filter(row=>row.keys.includes(key)).length;
    assert.equal(hash(join(folder,'../../../AgentScripts/ShelfSetupTrials.cs')),hash(setup));
    assert.equal(number('supply/Unused'),0);
    assert.equal(number('supply/Berry'),1);
    assert.equal(number('supply/Apple'),1);
    for(const row of entries)assert(row.keys.includes(row.primary));
    assert.equal(number('supply/Cedar'),1);
    const prefabs=entries.filter(entry=>entry.types.includes('GameObject'));
    assert.equal(prefabs.length,3);
    assert(prefabs[0].dependencies.some(dep=>prefabs.every(row=>row.dependencies.includes(dep))));
    proof.catalog={version:doc.addressablesVersion,source:hash(setup),assets:entries.length,
        red:number('red'),blue:number('blue'),routes:number('routes')};
    shelf.capture(lines,proof,folder);
}
