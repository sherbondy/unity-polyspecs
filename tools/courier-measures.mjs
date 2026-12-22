// Keep the game-side comparison and the server observation separate.
// The server records synthetic HTTP method, path and byte counts only.
// It never writes a hostname, port, body, header value or cookie value.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';

const hash=value=>createHash('sha256').update(value).digest('hex');
const keys=['checks','verbs','redirects','cancellations','bodies'];
const expected=[494,9,54,2,4];
const marker='HttpClient | '+expected.join(' ')+' PASS';
const verbs=['GET','HEAD','OPTIONS','DELETE','PUT','POST','PATCH','MERGE','PROPFIND'];

export function captureClient(lines,proof,parent){
    const reference=readFileSync(join(parent,'courier.values'),'utf8');
    const log=readFileSync(join(parent,'capture.log'),'utf8');
    assert(log.includes('Courier measurements '+expected[0])&&!log.includes('Exception:'));
    assert.deepEqual(lines.filter(line=>line.startsWith('HttpClient | ')),[marker]);
    assert.equal(reference,expected.join(' '));
    proof.client={...Object.fromEntries(keys.map((k,i)=>[k,expected[i]])),playerSha256:hash(reference)};
    verifyClient(proof);
}

export function verifyClient(proof){
    assert.equal(proof.packageId,'dev.polyspecs.tests.httpclient');
    assert.equal(proof.runner,'Lens Studio Simulator');
    assert.equal(proof.unity,'6000.7.1f1');
    assert(proof.packageBytes>0&&proof.packageBytes<=25000000&&proof.signatureVerified);
    assert.equal(proof.errors,0);
    assert(proof.usage?.entered&&proof.usage?.reached);
    assert(proof.checkpoints.some(x=>x.includes(marker)));
    assert.deepEqual(keys.map(k=>proof.client[k]),expected);
    assert.equal(proof.client.playerSha256,hash(expected.join(' ')));
}

function inspect(raw,player){
    // Either side can cancel a request before it reaches the origin.
    // Never count an absent request as proof of transmission.
    let cancelled=0;
    const list=raw.filter(r=>{
        assert.deepEqual(Object.keys(r).sort(),['auth','bytes','cookie','custom','method','mode','other','path']);
        for(const k of ['custom','auth','cookie','other'])assert.equal(typeof r[k],'boolean');
        assert.equal(r.mode,player||!r.other?'direct':'adapter');
        if(r.path!=='/slow')return true;
        assert(r.other&&!r.cookie&&!r.auth&&r.method==='GET'&&r.bytes===0);
        ++cancelled;
        return false;
    });
    assert(cancelled<=2);
    let i=0;
    function check(method,path,bytes=0,custom=false,auth=false,cookie=false){
        const row=list[i];
        assert(row,'Early end of HTTP trace');
        const other=i>=6,mode=player||!other?'direct':'adapter';
        assert.deepEqual(row,{mode,method,path,bytes,custom,auth,cookie,other});
        ++i;
    }
    check('GET','/encoded/gzip');
    check('GET','/bytes');
    check('POST','/echo',10);
    check('GET','/empty');
    check('DELETE','/missing');
    check('GET','/partial');
    for(const coding of ['gzip','raw','stack','unknown','long','gzip'])check('GET','/encoded/'+coding);
    for(const verb of verbs)check(verb,'/echo',['PUT','POST','PATCH'].includes(verb)?4:0,true);
    for(const size of [21,21,237])check('POST','/echo',size,true);
    check('PUT','/echo',7,true);
    for(let j=0;j<5;++j)check('GET','/echo',0,true);
    check('GET','/missing',0,true);
    check('GET','/session',0,true);
    check('GET','/echo',0,true,false,true);
    check('GET','/echo');
    check('GET','/session/end',0,true,false,true);
    check('GET','/echo',0,true);
    for(const verb of verbs)for(const code of [300,301,302,303,307,308]){
        const sent=['PUT','POST','PATCH'].includes(verb)?5:0;
        const get=code<=303&&verb==='POST';
        check(verb,'/redirect/'+code,sent,true,true);
        check(get?'GET':verb,'/echo',get?0:sent,true);
    }
    for(const path of ['/hop','/redirect/308','/loop','/loop','/with-fragment','/echo'])check('GET',path);
    check('GET','/redirect/302');
    check('GET','/echo');
    check('GET','/echo');
    check('GET','/bytes');
    assert.equal(i,list.length);
    return {requests:raw.length,cancelled};
}

export function clientTraffic(trace,proof){
    verifyClient(proof);
    const starts=trace.flatMap((r,i)=>!r.other&&r.path==='/encoded/gzip'?[i]:[]);
    assert.deepEqual(starts,[0,starts[1]]);
    const player=inspect(trace.slice(0,starts[1]),true);
    const simulator=inspect(trace.slice(starts[1]),false);
    const direct=trace.slice(starts[1]).filter(x=>x.mode==='direct').length;
    return {packageSha256:proof.packageSha256,player,simulator,direct,adapter:simulator.requests-direct,
        verbs,trafficSha256:hash(JSON.stringify(trace))};
}
