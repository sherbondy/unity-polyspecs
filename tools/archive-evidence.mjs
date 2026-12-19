// Compare independent Unity Editor, Metal player and Simulator captures.
// Prove that all three used the same client, scripts and bundle bytes.
import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {componentEvidence} from './component-evidence.mjs';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const digest=file=>sha(readFileSync(file));
function scriptEvidence({name,pack=name,test,checks,count,types,inputs,inspect,compare}){
    const id=name.toLowerCase();
    const data=types.map(t=>'Runtime/'+t+'.cs');
    const generated=['Editor/'+pack+'Inputs.cs','Editor/'+pack+'Stage.cs','Editor/'+name+'Reference.cs',
        'Runtime/'+name+'Player.cs'];
    const sources=()=>Object.fromEntries(generated.map(file=>[file,digest('Validation/'+file)]));
    const evidence=componentEvidence({
        name,id,test,checks,count,tolerance:0,clientDir:'UnsafeLab',testsDir:'UnsafeChecks',
        assets:['Assemblies/UnsafeLab/PolySpecs.UnsafeLab.asmdef','Assemblies/UnsafeChecks/PolySpecs.UnsafeChecks.asmdef',...data],
        assetDirs:['UnsafeLab','UnsafeChecks'],
        validate(q,actual,proof){
            assert(proof.nativeBytes>=64000&&proof.diagnostics.includes('PS355'));
            const player=proof.player;
            assert.deepEqual(player.sources,sources());
            assert.equal(player.renderer,'Metal');
            assert.equal(player.unity,proof.unity);
            assert.match(proof.unity,/^6000\.7\./);
            assert.equal(player.checks,checks);
            assert.equal(player.values,count);
            assert.equal(player.sha256,sha(Buffer.from(proof.comparison.reference,'base64')));
            assert.deepEqual(Object.keys(player.assets),inputs);
            assert.equal(new Set(Object.values(player.assets)).size,inputs.length);
            for(const h of Object.values(player.assets))assert.match(h,/^[a-f0-9]{64}$/);
            compare(q);
        }
    });
    function capture(lines,proof,folder){
        const lab=resolve('.work/SampleLab'),builds=join(lab,'Builds');
        const dir=readFileSync(join(builds,'latest-'+id+'-reference.txt'),'utf8').trim();
        assert.equal(dirname(dir),builds);
        assert.match(dir,new RegExp('/'+name+'Reference-[a-f0-9]{32}$'));
        const app=join(dir,name+'Reference.app/Contents');
        const built=statSync(join(app,'MacOS/SampleLab'));
        assert(built.isFile()&&built.size>0);
        for(const part of [name+'Player',name+'Trial',...types]){
            const file=join(lab,'Assets/UnsafeLab',part+'.cs');
            assert.equal(digest(file),digest('Validation/Runtime/'+part+'.cs'));
            assert(statSync(file).mtimeMs<=built.mtimeMs,'Rebuild the standalone reference after changing the client');
        }
        const log=join(dir,'player.log');
        assert(statSync(log).mtimeMs>=built.mtimeMs);
        const records=readFileSync(log,'utf8').split(/\r?\n/),prefix='PolySpecs '+id+' ';
        const stamp=prefix+'reference | '+proof.unity+' | Metal | '+checks+' checks | '+count+' values | PASS';
        assert.deepEqual(records.filter(x=>x.startsWith(prefix+'reference')),[stamp]);
        assert(!records.some(x=>/Exception:|Assertion failed|Fatal Error/.test(x)),'Unexpected player errors');
        const samples=records.filter(x=>x.startsWith(prefix+'bytes '));
        assert.equal(samples.length,1);
        const bytes=Buffer.from(samples[0].split(' ').pop(),'base64');
        assert.equal(bytes.length,count*4);
        const scene=JSON.parse(readFileSync(join(folder,'../scene.json')));
        const report=JSON.parse(readFileSync(join(folder,'../report.json')));
        const methods=Object.entries(report.apiReferences).filter(([k])=>k.startsWith('UnityEngine.AssetBundle::LoadAsset'));
        assert(methods.length&&methods.every(([,v])=>v==='managed'));
        inspect(scene.types.$archives,scene);
        const assets={};
        for(const input of inputs){
            const asset=pack+'/'+input;
            const index=new Map(scene.streamFiles).get(asset);
            const content=Buffer.from(scene.streamBlocks[index],'base64');
            assert.equal(sha(content),digest(join(lab,'Assets/StreamingAssets',asset)));
            assert.equal(sha(content),digest(join(app,'Resources/Data/StreamingAssets',asset)));
            assert.equal(content.toString('ascii',0,8),'UnityFS\0');
            assets[input]=sha(content);
        }
        proof.player={sources:sources(),renderer:'Metal',unity:proof.unity,checks,values:count,sha256:sha(bytes),assets};
        evidence.capture(lines,proof,folder);
    }
    return {capture,verify:evidence.verify};
}
const ids=types=>types.map(type=>'PolySpecs.UnsafeLab:PolySpecs.Measurements.Depot.'+type);
export const depot=scriptEvidence({
    name:'Depot',test:'SharedAssets',checks:31,count:96,types:['DepotRoute','DepotStation'],
    inputs:['art','station','routes','manifest'],
    inspect:archive=>assert.deepEqual(Object.keys(archive.scripts).sort(),ids(['DepotRoute','DepotStation'])),
    compare(q){
        assert.deepEqual(q.slice(0,2),[3,7]);
        assert.deepEqual(q.slice(-23),q.slice(2,25));
    }
});
export const transit=scriptEvidence({
    name:'Transit',test:'ReferenceRegistry',checks:17,count:148,types:['DepotMap'],
    inputs:['transit','manifest'],
    inspect(archive){
        assert.deepEqual(Object.keys(archive.scripts),ids(['DepotMap']));
        assert.deepEqual(Object.keys(archive.managed).sort(),ids(['Adult','Child']));
    },
    compare(q){
        assert.deepEqual(q.slice(0,14),[4,2,21,8,23,8,24,8,25,8,27,8,29,8]);
        assert.deepEqual(q.slice(0,74),q.slice(74));
    }
});
export const gantry=scriptEvidence({
    name:'Gantry',test:'PrefabScripts',checks:33,count:72,types:['GantryRelay','GantryHub'],
    inputs:['gantry','manifest'],
    inspect(archive){
        assert.deepEqual(Object.keys(archive.scripts),ids(['GantryHub']));
        assert.deepEqual(Object.keys(archive.components),ids(['GantryRelay']));
    },
    compare(q){
        for(const start of [8,48])assert.deepEqual(q.slice(start,start+8),q.slice(0,8));
        assert.deepEqual(q.slice(16,24),q.slice(56,64));
        assert.deepEqual(q.slice(40,48),[7,.875,0,0,1,2,1,1]);
        assert.deepEqual(q.slice(64),[3,.375,0,0,1,1,0,1]);
    }
});
export const pulley=scriptEvidence({
    name:'Pulley',test:'MovingPrefabs',checks:35,count:132,types:[],
    inputs:['pulley','manifest'],
    inspect(_archive,scene){
        assert(scene.world3D&&scene.world2D&&scene.polygons);
    },
    compare(q){
        assert.deepEqual(q.slice(0,49),q.slice(49,98));
        assert.deepEqual(q.slice(6,15),[.125,.25,.1875,2,5,-.4375,1.5,.125,0]);
        assert.deepEqual(q.slice(24,34),[.3125,-.25,1,128,10,32,.25,1.75,.0625,.625]);
        for(let i=0;i<8;i++){
            const offset=98+i*4,t=(i+1)/64;
            assert.deepEqual(q.slice(offset,offset+4),[2*t,t,-2*t,t]);
        }
        assert.deepEqual(q.slice(-2),[.3125,.1875]);
    }
});
export const crane=scriptEvidence({
    name:'Crane',test:'PersistentCalls',checks:26,count:156,types:['CraneSwitch'],
    inputs:['crane','manifest'],
    inspect(archive){
        assert.deepEqual(Object.keys(archive.components),ids(['CraneSwitch']));
        const row=archive.listeners[Object.values(archive.components)[0]];
        for(const signature of ['Step()','Receive(System.Int32)','Receive(System.Single)',
            'Accept(System.Boolean)','Route(GameObject)','Route(System.String)','Mark(System.Int32,System.String)'])
            assert(Number.isInteger(row[signature].id));
        assert.deepEqual(archive.listeners.GameObject['SetActive(System.Boolean)'].builtin,['GameObject','SetActive']);
    },
    compare(q){
        for(const i of [38,76])assert.deepEqual(q.slice(i,i+38),q.slice(0,38));
        assert.deepEqual(q.slice(10,25),[2,8,2,0,4,0,4,4,4,2,8,8,2,2,6]);
        assert.deepEqual(q.slice(114,121),q.slice(-7));
        assert.deepEqual(q.slice(121,149),[1,13,0,.75,1,0,1,1,36,7,.75,1,0,1,
            2,0,0,.75,1,0,1,2,49,7,.75,1,0,1]);
    }
});
export const yard=scriptEvidence({
    name:'Yard',pack:'Gantry',test:'ManifestRetention',checks:26,count:56,types:['GantryRelay','GantryHub'],
    inputs:['gantry','manifest'],
    inspect(archive){
        assert.deepEqual(Object.keys(archive.scripts),ids(['GantryHub']));
        assert.deepEqual(Object.keys(archive.components),ids(['GantryRelay']));
    },
    compare(q){
        assert.deepEqual(q.slice(0,8),q.slice(-8));
        assert.deepEqual(q.slice(8,16),q.slice(24,32));
        assert.deepEqual(q.slice(32,36),[.875,.875,0,0]);
        assert.deepEqual(q.slice(40,44),[.375,.875,0,0]);
    }
});
