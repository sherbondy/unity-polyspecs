import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {componentEvidence} from './component-evidence.mjs';

const setup='Validation/Editor/LandfallSetupTrials.cs';
const hash=path=>createHash('sha256').update(readFileSync(path)).digest('hex');

// Landfall records the load event, its mode, the event's root count, then
// the root count, payload and marker position (in mm) observed by the caller.
const quarry=[11,1,1,1,3,-120],jetty=[12,1,1,1,7,120];
const values=[
    2,1,1,0,0,74, // two locations, deferred scene, priority
    ...quarry,1,...jetty,2,21,1,1,22,0,
    ...quarry,21,1, // explicit ownership survives SceneManager unload
    ...jetty,22,
    ...[jetty,jetty,quarry,quarry,quarry].flatMap(row=>[...row,row[0]+10,1,0]),
    9,9,0
];
const landfall=componentEvidence({
    name:'Landfall',id:'landfall',test:'SceneOwnership',count:88,checks:116,tolerance:0,localBuild:true,
    clientDir:'AddressLab',testsDir:'AddressTests',
    assets:['Runtime/PolySpecs.AddressLab.asmdef','PlayMode/PolySpecs.AddressTests.asmdef','Runtime/LandfallMarker.cs'],
    assetDirs:['AddressLab','AddressTests','AddressLab'],
    validate(reference,simulator,proof){
        assert.equal(proof.unity,'6000.7.1f1');
        assert.deepEqual(proof.levels,{version:'4.2.0',setup:hash(setup),scenes:3,
            local:['port/Jetty','port/Quarry'],labels:['coast']});
        assert(!proof.diagnostics.includes('PS198'));
        assert.deepEqual(reference,values);
        assert.deepEqual(simulator,values);
    }
});
export const verifyLandfall=landfall.verify;
export function captureLandfall(lines,proof,folder){
    const doc=JSON.parse(readFileSync(join(folder,'../scene.json')));
    assert.equal(hash(join(folder,'../../../AgentScripts/LandfallSetupTrials.cs')),hash(setup));
    const local=doc.addresses.map(row=>{
        const scene=doc.scenes.find(s=>s.index===row.scene);
        assert.equal(scene.addressOnly,true);
        assert.equal(scene.name,row.primary.split('/')[1]);
        assert(row.keys.includes('coast'));
        assert(row.keys.includes(row.primary));
        assert.deepEqual(row.types,['ResourceManagement.ResourceProviders.SceneInstance']);
        assert.equal(doc.nodes.filter(n=>n.scene===row.scene&&n.name===scene.name+' marker').length,1);
        return row.primary;
    }).sort();
    assert.equal(doc.scenes.filter(row=>row.addressOnly).length,2);
    proof.levels={version:doc.addressablesVersion,setup:hash(setup),scenes:doc.scenes.length,local,labels:['coast']};
    landfall.capture(lines,proof,folder);
}
