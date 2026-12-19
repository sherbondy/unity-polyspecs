import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {componentEvidence} from './component-evidence.mjs';

const setup='Validation/Editor/ShelfSetupTrials.cs';
const hash=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const values=[1,1,15,1,1,1,1,1,1,1,4,1,15,1,1,1,0,1,1,1,1];

const stockroom=componentEvidence({
    name:'Stockroom',id:'stockroom',test:'ComputedKeysAndLocations',count:21,checks:16,tolerance:0,localBuild:true,
    clientDir:'AddressLab',testsDir:'AddressTests',
    assets:['Runtime/PolySpecs.AddressLab.asmdef','PlayMode/PolySpecs.AddressTests.asmdef'],
    assetDirs:['AddressLab','AddressTests'],
    validate(reference,simulator,proof){
        assert.equal(proof.unity,'6000.7.1f1');
        assert.deepEqual(proof.catalog,{version:'4.2.0',source:hash(setup),assets:6,red:2,blue:2,routes:2});
        assert.deepEqual(proof.diagnostics,['PS486']);
        assert.deepEqual(reference,values);
        assert.deepEqual(simulator,values);
    }
});
export const verifyStockroom=stockroom.verify;
export function captureStockroom(lines,proof,folder){
    const doc=JSON.parse(readFileSync(join(folder,'../scene.json')));
    const entries=doc.addresses;
    const number=key=>entries.filter(row=>row.keys.includes(key)).length;
    assert.equal(hash(join(folder,'../../../AgentScripts/ShelfSetupTrials.cs')),hash(setup));
    assert.equal(number('supply/Unused'),1);
    assert.equal(number('supply/Berry'),1);
    assert.equal(number('supply/Cedar'),1);
    const prefabs=entries.filter(entry=>entry.types.includes('GameObject'));
    assert.equal(prefabs.length,4);
    const guids=new Set();
    for(const row of entries){
        assert(row.keys.includes(row.primary));
        const ids=row.keys.filter(key=>/^[a-f0-9]{32}$/.test(key));
        assert.equal(ids.length,1);
        guids.add(ids[0]);
    }
    assert.equal(guids.size,entries.length);
    assert(prefabs[0].dependencies.some(dep=>prefabs.every(row=>row.dependencies.includes(dep))));
    proof.catalog={version:doc.addressablesVersion,source:hash(setup),assets:entries.length,
        red:number('red'),blue:number('blue'),routes:number('routes')};
    stockroom.capture(lines,proof,folder);
}
