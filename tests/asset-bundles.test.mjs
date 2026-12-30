import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';
import {crc32} from 'node:zlib';
import {runtimeSource,polyScene} from '../tools/runtime.mjs';
import {verifyHeaders} from '../tools/headers-evidence.mjs';
import {verifyFreight} from '../tools/freight-evidence.mjs';
import {verifyDownloads} from '../tools/downloads-evidence.mjs';
import {verifyHashing} from '../tools/hashing-evidence.mjs';
import {verifyOwnership} from '../tools/ownership-evidence.mjs';
import {verifyVersions} from '../tools/versions-evidence.mjs';
import {verifyBundle} from '../tools/bundle-evidence.mjs';
import {encodeSchemas,extractSchemas} from '../tools/asset-schemas.mjs';

const receipt=id=>JSON.parse(readFileSync('Validation/simulator/'+id+'.json'));
const code=runInNewContext(runtimeSource+'\n;({polyUnityArchive,polySerializedFile,polyArchiveSchemas})',{});
const fail=message=>{throw new Error(message)};
const native={crc(data,dest){new DataView(dest.buffer).setUint32(0,crc32(data),true);return 4;}};
const api=code.polyUnityArchive(native,bytes=>Buffer.from(bytes).toString(),fail);

test('Unity and the signed Lens agree on hash words, unaligned data and incremental appends',()=>{
    const proof=receipt('hashing');
    assert.equal(verifyHashing(proof),0);
    const bytes=Buffer.from(proof.comparison.simulator,'base64');
    bytes.writeFloatLE(1,0);proof.comparison.simulator=bytes.toString('base64');
    assert.throws(()=>verifyHashing(proof));
});

test('preflight validation and mutations during and after a send preserve exception classes',()=>{
    const proof=receipt('headers');
    assert.equal(verifyHeaders(proof),0);
    const bytes=Buffer.from(proof.comparison.simulator,'base64');
    bytes.writeFloatLE(2,bytes.length-4);
    proof.comparison.simulator=bytes.toString('base64');
    assert.throws(()=>verifyHeaders(proof));
});

test('managed handler release overrides actually execute through base references',()=>{
    const proof=receipt('replay-ownership');
    assert.equal(verifyOwnership(proof),0);
    proof.disposeEntries.DownloadHandlerBuffer[1]--;
    assert.throws(()=>verifyOwnership(proof));
});

test('Play Mode, standalone Metal and Lens agree on the asset stream including stripped objects',()=>{
    const proof=receipt('bundle');
    assert.equal(verifyBundle(proof),0);
    proof.player.sha256='f'.repeat(64);
    assert.throws(()=>verifyBundle(proof));
});

test('Unity cache validation, version selection and memory blocks match every Lens measurement',()=>{
    const proof=receipt('versions');
    assert.equal(verifyVersions(proof),0);
    for(const k of [0,7,70,71,87]){
        const copy=structuredClone(proof);
        const bytes=Buffer.from(copy.comparison.simulator,'base64');
        bytes.writeFloatLE(0,k*4);
        copy.comparison.simulator=bytes.toString('base64');
        assert.throws(()=>verifyVersions(copy));
    }
});

test('all ten Unity factory overloads and ten handler declarations execute in the signed Lens',()=>{
    const proof=receipt('downloads');
    assert.equal(verifyDownloads(proof),0);
    for(const id of Object.keys(proof.factories)){
        const copy=structuredClone(proof);copy.factories[id][1]=0;
        assert.throws(()=>verifyDownloads(copy));
    }
    for(const id of Object.keys(proof.handlers)){
        const copy=structuredClone(proof);copy.handlers[id]=0;
        assert.throws(()=>verifyDownloads(copy));
    }
});

test('loopback and same-origin HTTP bundle requests deliver identical bytes with a 307 and cache hit',()=>{
    const proof=receipt('replay-freight');
    assert.equal(proof.unity,'6000.7.1f1');
    assert.throws(()=>verifyFreight(receipt('freight')));
    assert.equal(verifyFreight(proof),0);
    proof.transport['tools/bundle-server.mjs']='unrecorded';
    assert.throws(()=>verifyFreight(proof));
});

function sample(){
    const data=Uint8Array.from({length:262403},(_,i)=>i*29&255);
    const source={player:'5.x.x',engine:'6000.2.6f2',data,hash:new Uint8Array(16),
        files:[{pos:0,len:data.length,path:'CAB-first',kind:4}]};
    return {source,bytes:api.repack(source,0)};
}
test('the UnityFS writer preserves nonzero offsets, CRC and independent seekable blocks',()=>{
    const {source,bytes}=sample(),file=new Uint8Array(bytes.length+97);
    file.set(bytes,79);
    const crc=crc32(source.data),r=api.read(file,crc,79);
    assert.deepEqual(Array.from(r.blocks,x=>x.mode),[0,0,0]);
    assert.equal(r.files[0].path,'CAB-first');
    assert.deepEqual(Buffer.from(r.extract(r.files[0])),Buffer.from(source.data));
    file[file.length-21]^=1;
    assert.throws(()=>api.read(file,crc,79),/CRC/);
    assert.throws(()=>api.read(file,0,-1),/offset/);
    assert.throws(()=>api.read(file,0,Number.MAX_SAFE_INTEGER),/offset/);
});
test('malformed UnityFS tables, object headers and unsupported compression are rejected',()=>{
    const {bytes}=sample();
    for(const n of [0,1,7,8,12,13,26,32,40,52,64,112,bytes.length-1])
        assert.throws(()=>api.read(bytes.subarray(0,n)));
    const clone=()=>Uint8Array.from(bytes);
    const version=clone();version[11]=10;
    assert.throws(()=>api.read(version),/version/);
    const large=clone();new DataView(large.buffer).setUint32(64+20,0x80000000);
    assert.throws(()=>api.read(large),/oversized/);
    const bad=clone();new DataView(bad.buffer).setUint16(64+28,11);
    assert.throws(()=>api.read(bad),/compression/);
    assert.throws(()=>extractSchemas(bytes),/version/);
    const f=code.polySerializedFile(api,b=>Buffer.from(b).toString(),fail);
    assert.throws(()=>f.readObject({info:{key:'42-missing'},bytes:new Uint8Array(0)}),/No schema/);
    assert.throws(()=>f.metadata(new Uint8Array(4)),/Truncated/);
});
test('stripped schemas round trip by class and exact type hash and contain no player data',()=>{
    const schemas=code.polyArchiveSchemas();
    for(const k of Object.keys(schemas)){
        assert.match(k,/^\d+-[a-f0-9]{32}$/);
        assert(!k.startsWith('114-')&&!k.startsWith('115-'));
    }
    const src=encodeSchemas(new Map(Object.entries(schemas)));
    assert.equal(src,readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/archiveSchemas.js','utf8'));
    assert(!/journey|Ledger|Swatch|Lantern|assets\/route/i.test(src));
});
function platform(response){
    const calls=[],url='https://example.com/route';
    const doc={v:1,nodes:[],origin:[0,0,0],rotation:[0,0,0,1],scale:100,
        bundles:true,hashes:true,archive:true,storage:{},i64:true,pixels:true,mutableMeshes:[],textAssets:[],
        webOrigins:['https://example.com'],scenes:[{index:0,name:'Home',path:'Assets/Home.unity'}]};
    const s=polyScene(doc,[],{archive:native,webRead:(url,method,headers,limit,t)=>{
        calls.push(method);
        if(response)t.finish({url,status:200,bytes:response});
    }});
    const request=(crc=0)=>{
        const h=s.bundles.call('Networking.DownloadHandlerAssetBundle','.ctor',null,[url,crc],'UInt32');
        const r=s.call('Networking.UnityWebRequest','.ctor',null,[url,'GET',h,null]);
        s.call('Networking.UnityWebRequest','SendWebRequest',r,[]);
        return {h,r};
    };
    return {s,request,calls};
}
test('bad CRC or invalid UnityFS metadata settles once as data processing failure',()=>{
    const {bytes}=sample();
    for(const crc of [1,0]){
        const {s,request}=platform(bytes);
        const {r,h}=request(crc);
        assert.equal(r.isDone,0);
        s.tick(.01);s.tick(.01);
        assert.equal(r.isDone,1);assert.equal(r.result,4);
        assert.equal(h.isDownloadComplete,0);assert(!h.bundle);
        assert.match(h.error,crc?/CRC/:/version/);
        assert.equal(s.bundles.call('AssetBundle','GetAllLoadedAssetBundles_Native',null,[]).length,0);
    }
});
test('aborting a deferred AssetBundle handler does not populate a cache or expose content',()=>{
    const {s,request}=platform(null);
    const {r,h}=request();
    assert.equal(h.isDone,0);
    assert.equal(h.isDownloadComplete,0);
    s.call('Networking.UnityWebRequest','Abort',r,[]);
    assert.equal(r.result,0);
    assert.equal(h.isDone,1);
    s.tick(.01);
    assert.equal(r.result,2);
    assert.equal(h.isDone,1);
    assert.equal(h.isDownloadComplete,1);
    assert.equal(s.bundles.call(h.kind,'get_assetBundle',h,[]),null);
    s.call('Networking.UnityWebRequest','Dispose',r,[]);
    assert.throws(()=>s.bundles.call(h.kind,'get_assetBundle',h,[]),/disposed/);
});
