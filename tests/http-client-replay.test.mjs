import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {clientTraffic,verifyClient} from '../tools/courier-measures.mjs';

const read=file=>JSON.parse(readFileSync(new URL('../Validation/'+file+'.json',import.meta.url)));
const proof=read('simulator/httpclient');
const {comparison,rows}=read('httpclient-traffic');

test('The original HttpClient program and two loopback origins agree in Unity and a signed Lens',()=>{
    verifyClient(proof);
    const checked=clientTraffic(rows,proof);
    assert.deepEqual(checked,comparison);
    assert.equal(checked.verbs.length,9);
    assert.equal(checked.direct,6);
    assert(checked.adapter>=108);
    assert.equal(checked.player.requests-checked.player.cancelled,checked.simulator.requests-checked.simulator.cancelled);
});

test('Server evidence binds a complete trace to the replay and rejects changed bodies, headers and methods',()=>{
    const edit=(match,patch)=>{
        const copy=structuredClone(rows),index=copy.findIndex((x,i)=>i>=comparison.player.requests&&match(x));
        assert(index>=0);
        Object.assign(copy[index],patch);
        assert.throws(()=>clientTraffic(copy,proof));
    };
    edit(r=>r.path==='/echo'&&r.method==='MERGE',{method:'GET'});
    edit(r=>r.path==='/redirect/308'&&r.bytes>0,{bytes:0});
    edit(r=>r.path==='/echo'&&r.method==='GET'&&r.custom&&!r.auth,{auth:true});
    edit(r=>r.path==='/echo'&&!r.cookie,{cookie:true});
    edit(r=>r.path==='/echo'&&r.mode==='adapter',{mode:'direct'});
    edit(r=>r.path==='/loop',{headers:[]});
    assert.throws(()=>clientTraffic(rows.slice(0,-1),proof));
    assert.throws(()=>clientTraffic(rows.concat(rows.at(-1)),proof));
    assert.throws(()=>verifyClient({...proof,errors:1}));
    assert.throws(()=>verifyClient({...proof,client:{...proof.client,redirects:0}}));
    assert.throws(()=>verifyClient({...proof,checkpoints:[]}));
    assert.throws(()=>verifyClient({...proof,signatureVerified:false}));
});
