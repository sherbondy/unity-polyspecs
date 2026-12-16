import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {componentEvidence} from './component-evidence.mjs';
import {readEntries} from './library-evidence.mjs';

const factory='UnityEngine.Networking.UnityWebRequestAssetBundle::GetAssetBundle(';
const handler='UnityEngine.Networking.DownloadHandlerAssetBundle::';
const evidence=componentEvidence({
    name:'Downloads',id:'downloads',test:'BundleRequests',checks:139,count:150,tolerance:0,
    clientDir:'UnsafeLab',testsDir:'UnsafeChecks',
    assets:['Assemblies/UnsafeLab/PolySpecs.UnsafeLab.asmdef','Assemblies/UnsafeChecks/PolySpecs.UnsafeChecks.asmdef'],
    assetDirs:['UnsafeLab','UnsafeChecks'],
    validate(q,actual,proof){
        assert(proof.nativeBytes>=64000);
        for(let i=0;i<15;i++)assert.deepEqual(q.slice(10*i,10*i+10),
            [i,1,1,i%2,5,28,262273,(32+31*i)&255,(128-31*i)&255,+(i>=4&&i!==10)]);
        const seen=new Set();
        for(const first of ['System.String','System.Uri']){
            for(const tail of ['','System.UInt32','System.UInt32,System.UInt32','UnityEngine.Hash128,System.UInt32',
                'UnityEngine.CachedAssetBundle,System.UInt32']){
                const [method,count]=proof.factories[first+(tail?','+tail:'')];
                assert(Number.isInteger(method)&&method>=0&&method<proof.methods&&!seen.has(method));
                seen.add(method);
                assert.equal(count,tail==='System.UInt32'?2:1);
            }
        }
        assert.equal(Object.keys(proof.factories).length,10);
        assert.deepEqual(proof.handlers,{
            '.ctor-UInt32-2':5,'.ctor-UInt32-3':3,'.ctor-Hash128-3':3,
            '.ctor-CachedAssetBundle-3':3,'.ctor-String-4':1,
            GetContent:15,get_assetBundle:15,get_autoLoadAssetBundle:30,
            set_autoLoadAssetBundle:15,get_isDownloadComplete:45
        });
    }
});
export function captureDownloads(lines,proof,folder){
    const report=JSON.parse(readFileSync(join(folder,'..','report.json')));
    assert.equal(report.sha256,proof.packageSha256);
    const entries=readEntries(lines,proof);
    const calls=lines.filter(line=>line.startsWith('Bundle handlers '));
    assert.equal(calls.length,1);
    proof.handlers=JSON.parse(calls[0].slice('Bundle handlers '.length));
    proof.factories={};
    let declarations=0;
    for(const [key,mode] of Object.entries(report.apiReferences)){
        if(key.startsWith(handler)){assert.equal(mode,'binding');declarations++;}
        if(!key.startsWith(factory))continue;
        assert.equal(mode,'managed');
        const ids=report.emittedDeclarations[key];
        assert.equal(ids.length,1);
        proof.factories[key.slice(factory.length,key.indexOf(')'))]=[ids[0],entries[ids[0]]];
    }
    assert.equal(declarations,10);
    evidence.capture(lines,proof,folder);
}
export const verifyDownloads=evidence.verify;
