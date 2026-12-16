import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';
import {readFileSync} from 'node:fs';
import {verifyTuples} from '../tools/tuples-evidence.mjs';
import {verifyFolders} from '../tools/folders-evidence.mjs';

for(const [id,verify] of [['folders',verifyFolders],['tuples',verifyTuples]]){
    test(id+' compares every recorded value in the standalone Lens with its Unity test',()=>{
        const proof=JSON.parse(readFileSync('Validation/simulator/'+id+'.json'));
        assert.equal(verify(proof),0);
        const bytes=Buffer.from(proof.comparison.simulator,'base64');
        bytes.writeFloatLE(-999,bytes.length-4);
        proof.comparison.simulator=bytes.toString('base64');
        assert.throws(()=>verify(proof));
    });
}

function start(data=new Map(),quota=1<<20){
    const store={getAllKeys:()=>Array.from(data.keys()),has:k=>data.has(k),getString:k=>data.get(k),
        putString:(k,v)=>data.set(k,v),remove:k=>data.delete(k),getMaxSizeInBytes:()=>quota,
        getSizeInBytes:()=>Array.from(data.values()).reduce((n,s)=>n+s.length,0)};
    const s=polyScene({v:1,nodes:[],types:{},collections:true,scheduling:true,storage:{},volumes:true,i64:true,
        streamFiles:[['inline/file.dat',0]],streamBlocks:['YQ=='],fileStreams:true},[],{store});
    const dir=(name,...args)=>s.volumes.call('Directory',name,null,args);
    const file=(name,...args)=>s.storage.file(name,args);
    return {s,dir,file};
}
test('directories and data persist together and only expose the game file namespace',()=>{
    const data=new Map([['other','private']]);
    const {file,dir}=start(data);
    dir('CreateDirectory','/persistent/levels/empty');
    dir('CreateDirectory','/cache/session');
    file('WriteAllBytes','/persistent/levels/one.dat',[0,255,20]);
    file('WriteAllText','/cache/session/temporary','scratch');
    assert.equal(dir('Exists','/data/StreamingAssets/inline'),1);
    assert.deepEqual(Array.from(dir('GetFiles','/data/StreamingAssets','*',1)),['/data/StreamingAssets/inline/file.dat']);
    const reloaded=start(data);
    assert.equal(reloaded.dir('Exists','/persistent/levels/empty'),1);
    assert.equal(reloaded.dir('Exists','/cache/session'),0);
    assert.deepEqual(Array.from(reloaded.file('ReadAllBytes','/persistent/levels/one.dat')),[0,255,20]);
    reloaded.dir('Move','/persistent/levels','/persistent/maps');
    assert.equal(reloaded.file('Exists','/persistent/maps/one.dat'),1);
    assert.equal(reloaded.file('Exists','/persistent/levels/one.dat'),0);
    reloaded.dir('Delete','/persistent/maps',true);
    assert.deepEqual(Array.from(data),[['other','private']]);
});
test('failed writes, moves and File.Replace roll back all affected names and content',()=>{
    const data=new Map(),seed=start(data);
    seed.dir('CreateDirectory','/persistent/a');
    seed.file('WriteAllText','/persistent/a/old','old bytes');
    seed.file('WriteAllText','/persistent/a/new','new bytes');
    const cap=Array.from(data.values()).reduce((n,s)=>n+s.length,0);
    const {s,file,dir}=start(data,cap);
    const before=new Map(data);
    assert.throws(()=>file('WriteAllText','/persistent/a/old','huge'.repeat(100)),/quota/);
    assert.deepEqual(data,before);
    assert.throws(()=>dir('Move','/persistent/a','/persistent/verylongname'),/quota/);
    assert.deepEqual(data,before);
    assert.throws(()=>s.volumes.call('File','Replace',null,['/persistent/a/new','/persistent/a/old','/persistent/a/backup']),/quota/);
    assert.deepEqual(data,before);
    assert.equal(file('ReadAllText','/persistent/a/new'),'new bytes');
    assert.equal(dir('Exists','/persistent/a'),1);
});
test('directory traversal, busy files and protected resources cannot mutate a volume',()=>{
    const {s,file,dir}=start();
    const here='/cache/a';
    const info=dir('CreateDirectory',here);
    assert.throws(()=>s.volumes.call('DirectoryInfo','CreateSubdirectory',info,['../out']));
    assert.throws(()=>dir('CreateDirectory','/etc/escape'));
    assert.throws(()=>file('WriteAllText','/cache/../persistent/link','value'));
    assert.throws(()=>dir('Delete','/data/StreamingAssets/inline',true));
    assert.throws(()=>dir('Delete','/persistent',true));
    const stream={};
    s.fileStreams.call('.ctor',[stream,here+'/state',2,3]);
    assert.throws(()=>dir('Delete',here,true),/in use/);
    assert.throws(()=>dir('Move',here,'/cache/moved'),/in use/);
    s.fileStreams.call('Dispose',[stream,true]);
    dir('Delete',here,true);
    assert.equal(dir('Exists',here),0);
});
