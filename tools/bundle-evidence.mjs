import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {componentEvidence} from './component-evidence.mjs';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const digest=file=>sha(readFileSync(file));
const generated=['Editor/BundleInputs.cs','Editor/BundleStage.cs','Editor/BundleReference.cs','Runtime/BundlePlayer.cs'];
const inputs=['raw','chunk','full','lean','manifest','index.txt'];
const sources=()=>Object.fromEntries(generated.map(file=>[file,digest('Validation/'+file)]));
const evidence=componentEvidence({
    name:'Bundle',id:'bundle',test:'UnityFS',checks:110,count:589,tolerance:0,
    clientDir:'UnsafeLab',testsDir:'UnsafeChecks',
    assets:['Assemblies/UnsafeLab/PolySpecs.UnsafeLab.asmdef','Assemblies/UnsafeChecks/PolySpecs.UnsafeChecks.asmdef'],
    assetDirs:['UnsafeLab','UnsafeChecks'],
    validate(q,actual,proof){
        assert(proof.nativeBytes>=64000&&proof.diagnostics.includes('PS355'));
        const player=proof.player;
        assert.deepEqual(player.sources,sources());
        assert.equal(player.renderer,'Metal');
        assert.equal(player.unity,proof.unity);
        assert.equal(player.checks,110);
        assert.equal(player.values,589);
        assert.equal(player.sha256,sha(Buffer.from(proof.comparison.reference,'base64')));
        assert.deepEqual(Object.keys(player.assets),inputs);
        assert.equal(new Set(Object.values(player.assets)).size,inputs.length);
        for(const h of Object.values(player.assets))assert.match(h,/^[a-f0-9]{64}$/);
        for(const start of [145,290,438])assert.deepEqual(q.slice(start,start+145),q.slice(0,145));
        assert.deepEqual(q.slice(435,438),[1,0,1]);
        assert.deepEqual(q.slice(-6),[0,131072,5,2,131072,5]);
    }
});

export const verifyBundle=evidence.verify;
export function captureBundle(lines,proof,folder){
    const lab=resolve('.work/SampleLab'),builds=join(lab,'Builds');
    const dir=readFileSync(join(builds,'latest-bundle-reference.txt'),'utf8').trim();
    assert.equal(dirname(dir),builds);
    assert.match(dir,/BundleReference-[a-f0-9]{32}$/);
    const app=join(dir,'BundleReference.app/Contents');
    const built=statSync(join(app,'MacOS/SampleLab'));
    assert(built.isFile()&&built.size>0);
    for(const name of ['BundlePlayer.cs','BundleTrial.cs']){
        const file=join(lab,'Assets/UnsafeLab',name);
        assert.equal(digest(file),digest('Validation/Runtime/'+name));
        assert(statSync(file).mtimeMs<=built.mtimeMs,'Rebuild the standalone reference after changing the client');
    }
    const log=join(dir,'player.log');
    assert(statSync(log).mtimeMs>=built.mtimeMs);
    const records=readFileSync(log,'utf8').split(/\r?\n/);
    const stamp='PolySpecs bundle reference | '+proof.unity+' | Metal | 110 checks | 589 values | PASS';
    assert.deepEqual(records.filter(x=>x.startsWith('PolySpecs bundle reference')),[stamp]);
    assert(!records.some(x=>/Exception:|Assertion failed|Fatal Error/.test(x)),'Unexpected player errors');
    const samples=records.filter(x=>x.startsWith('PolySpecs bundle bytes '));
    assert.equal(samples.length,1);
    const bytes=Buffer.from(samples[0].split(' ').pop(),'base64');
    assert.equal(bytes.length,589*4);
    const data=JSON.parse(readFileSync(join(folder,'../scene.json')));
    const report=JSON.parse(readFileSync(join(folder,'../report.json')));
    const methods=Object.entries(report.apiReferences).filter(([k])=>k.startsWith('UnityEngine.Networking.UnityWebRequestAssetBundle::'));
    assert.equal(methods.length,3);
    assert(methods.every(([,v])=>v==='managed'));
    const assets={};
    for(const id of inputs){
        const asset='ArchiveCheck/'+id;
        const index=new Map(data.streamFiles).get(asset);
        const content=Buffer.from(data.streamBlocks[index],'base64');
        assert.equal(sha(content),digest(join(lab,'Assets/StreamingAssets',asset)));
        assert.equal(sha(content),digest(join(app,'Resources/Data/StreamingAssets',asset)));
        if(id!=='index.txt')assert.equal(content.toString('ascii',0,8),'UnityFS\0');
        assets[id]=sha(content);
    }
    proof.player={sources:sources(),renderer:'Metal',unity:proof.unity,checks:110,values:589,sha256:sha(bytes),assets};
    evidence.capture(lines,proof,folder);
}
