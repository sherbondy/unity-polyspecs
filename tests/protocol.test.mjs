import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import test from 'node:test';
import {verifyProtocol,protocolRows} from '../tools/protocol-evidence.mjs';

const proof=JSON.parse(readFileSync('Validation/simulator/protocol.json','utf8'));

test('Unity 6.7 trailer fields, response status, version and completion callbacks agree in a signed Lens',()=>{
    assert.equal(verifyProtocol(proof),0);
    const details=protocolRows(proof.comparison.reference);
    assert.equal(details.length,5);
    assert.deepEqual(details[1],{
        id:'empty',callback:null,version:2,result:1,status:200,size:11,count:-1,
        header:'before',trailer:null,duplicate:null,sent:null,round:null
    });
    assert.equal(details[3].result,3);
    assert.equal(details[4].sent,'3');
    for(const key of ['PS319','PS484','PS485'])assert(proof.diagnostics.includes(key));
    const {runs}=JSON.parse(readFileSync('Validation/http-evidence.json'));
    assert.equal(runs.protocol.checks,proof.comparison.checks);
    assert.equal(runs.protocol.packageSha256,proof.packageSha256);
    execFileSync('python3',['-B','tools/http-evidence.py']);
});

test('wrong clients, unchanged result codes with different fields, and identical corrupt captures fail',()=>{
    const rejects=edit=>{
        const copy=structuredClone(proof);
        edit(copy);
        assert.throws(()=>verifyProtocol(copy));
    };
    rejects(p=>{p.unity='6000.2.6f2'});
    rejects(p=>{p.packageId='dev.polyspecs.tests.httpadapter'});
    rejects(p=>{p.transport={}});
    rejects(p=>{p.comparison.sources={}});
    rejects(p=>{p.comparison.simulator=p.comparison.simulator.slice(4)});
    for(const i of [0,1,21,22,23,24,25,26,48,68,89,110,130,131,263,654]){
        rejects(p=>{
            const body=Buffer.from(p.comparison.reference,'base64');
            body.writeFloatLE(body.readFloatLE(i*4)+1,i*4);
            p.comparison.simulator=p.comparison.reference=body.toString('base64');
        });
    }
});
