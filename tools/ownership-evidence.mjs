import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {componentEvidence} from './component-evidence.mjs';
import {readEntries} from './library-evidence.mjs';

const releases={
    DownloadHandlerAudioClip:2,DownloadHandlerBuffer:3,DownloadHandlerTexture:2,
    UploadHandlerRaw:7,UnityWebRequest:7
};
const evidence=componentEvidence({
    name:'Ownership',id:'ownership',label:'replay-ownership',application:'ownership',test:'Lifetimes',checks:23,count:265,tolerance:0,localBuild:true,
    clientDir:'UnsafeLab',testsDir:'UnsafeChecks',
    assets:['Assemblies/UnsafeLab/PolySpecs.UnsafeLab.asmdef','Assemblies/UnsafeChecks/PolySpecs.UnsafeChecks.asmdef'],
    assetDirs:['UnsafeLab','UnsafeChecks'],
    validate(q,actual,proof){
        assert.equal(proof.unity,'6000.7.1f1');
        assert.deepEqual(q.slice(0,4),[128,-1,128,128]);
        assert.deepEqual(q.slice(4,132),q.slice(134,262));
        assert.deepEqual(q.slice(132,134),[0,66]);
        assert.deepEqual(q.slice(-3),[1,1,88]);
        const ids=new Set();
        for(const [name,calls] of Object.entries(releases)){
            const [id,count]=proof.disposeEntries[name];
            assert(Number.isInteger(id)&&id>=0&&id<proof.methods&&!ids.has(id));
            ids.add(id);
            assert.equal(count,calls);
        }
    }
});
export function captureOwnership(lines,proof,folder){
    const report=JSON.parse(readFileSync(join(folder,'..','report.json')));
    assert.equal(report.sha256,proof.packageSha256);
    assert.equal(report.methods,proof.methods);
    const calls=readEntries(lines,proof);
    proof.disposeEntries={};
    for(const owner of Object.keys(releases)){
        const method='UnityEngine.Networking.'+owner+'::Dispose()->System.Void';
        assert.equal(report.apiReferences[method],'managed');
        const ids=report.emittedDeclarations[method];
        assert.equal(ids.length,1);
        proof.disposeEntries[owner]=[ids[0],calls[ids[0]]];
    }
    evidence.capture(lines,proof,folder);
}
export const verifyOwnership=evidence.verify;
