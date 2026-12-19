import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {verifyProjector} from '../tools/projector-evidence.mjs';
import {servePatterns} from '../tools/film-lab.mjs';

test('VideoPlayer prepares a URL, seeks, loops and presents a replacement URL, StreamingAssets and cache',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/projector.json'));
    assert.equal(verifyProjector(proof),0);
    const rejects=change=>{
        const copy=structuredClone(proof);
        change(copy);
        assert.throws(()=>verifyProjector(copy));
    };
    rejects(p=>p.checkpoints=p.checkpoints.filter(c=>!c.startsWith('Projector native')));
    rejects(p=>p.checkpoints=p.checkpoints.filter(c=>!c.includes('border pixels')));
    rejects(p=>delete p.comparison.sources['PlayMode/ProjectorChecks.cs']);
    rejects(p=>p.comparison.count--);
    rejects(p=>p.errors++);
    // A valid trace counts both the explicit seek and Unity's startup seek.
    rejects(p=>{
        for(const side of ['reference','simulator']){
            const values=Buffer.from(p.comparison[side],'base64');
            values.writeFloatLE(1,58*4);
            p.comparison[side]=values.toString('base64');
        }
    });
    for(const index of [0,12,25,27,30,32,42,46,55,56,58]){
        rejects(p=>{
            const bytes=Buffer.from(p.comparison.simulator,'base64');
            bytes.writeFloatLE(0,index*4);
            p.comparison.simulator=bytes.toString('base64');
        });
    }
});

test('Film lab offers only listed patterns, with complete and partial responses',()=>{
    const server=servePatterns(new Map([['/frame.mp4',Buffer.from('abcde')]]));
    function request(method='GET',range,url='/frame.mp4'){
        const result={};
        server.emit('request',{method,url,headers:{range}},{
            writeHead(status,headers){result.status=status;result.headers=headers},
            end(bytes){result.body=bytes?.toString()}
        });
        return result;
    }
    assert.equal(request().body,'abcde');
    assert.equal(request('HEAD').headers['Content-Length'],5);
    assert.equal(request('HEAD').body,undefined);
    assert.equal(request('GET','bytes=0-1').status,206);
    assert.equal(request('GET','bytes=0-1').body,'ab');
    assert.equal(request('GET','bytes=0-1').headers['Content-Range'],'bytes 0-1/5');
    assert.equal(request('GET','bytes=1-').body,'bcde');
    assert.equal(request('GET','bytes=-3').body,'cde');
    assert.equal(request('GET','bytes=2-90').body,'cde');
    for(const invalid of ['bytes=5-','bytes=3-1','bytes=-','bytes=0-1,2-3','units=0-1','bytes=-0'])
        assert.equal(request('GET',invalid).status,416);
    assert.equal(request('GET',undefined,'/../frame.mp4').status,404);
    assert.equal(request('POST').status,405);
});
