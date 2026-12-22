import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyCore} from '../tools/core-measures.mjs';
import {verifyRoute} from '../tools/route-measures.mjs';
import {verifySand} from '../tools/sand-measures.mjs';
import {verifyArc} from '../tools/work-measures.mjs';
import {verifyShooter} from '../tools/neon-measures.mjs';

const comparisons={core2d:verifyCore,workshop2d:verifyRoute,sandbox2d:verifySand,pinball:verifyArc,shooter:verifyShooter};
const read=name=>JSON.parse(readFileSync('Validation/simulator/'+name+'.json','utf8'));
function reject(name,change){
    const report=read(name);
    change(report.comparison,report);
    assert.throws(()=>comparisons[name](report),assert.AssertionError);
}
function rewrite(x,index,value){
    const b=Buffer.from(x.samples,'base64');
    b.writeFloatLE(value,4*index);
    x.samples=b.toString('base64');
}

for(const [name,verify] of Object.entries(comparisons)){
    test('Physics Core 2D / '+name+' requires a signed replay of the measured source',()=>{
        const proof=read(name);
        verify(proof);
        reject(name,(_,r)=>{r.signatureVerified=false});
        reject(name,(_,r)=>{r.nativeBytes=0});
        reject(name,(_,r)=>{r.checkpoints=[]});
        reject(name,x=>{delete x.sources[Object.keys(x.sources)[0]]});
        if(name!=='core2d'){
            reject(name,x=>{x.microseconds[1]=0});
            reject(name,x=>{x.microseconds.pop()});
        }
    });
}

test('Joint creation, CCD and custom drawing keep the Unity player results',()=>{
    const r=verifyCore(read('core2d'));
    assert.equal(r.count,3485);
    assert(r.strict>=r.exact&&r.exact>0);
    // At exactly one linear slop the first axis points up, even though
    // the nearest float32 representation of .005 is slightly smaller.
    reject('core2d',x=>rewrite(x,2862,1));
    reject('core2d',x=>rewrite(x,3484,NaN));
    reject('core2d',x=>{x.hingeStart++});
    reject('core2d',x=>{x.drawing[0]++});
    reject('core2d',x=>{x.samples+='A'});
});

test('Workshop switches 34 scenes and retires the preceding scene',()=>{
    assert.deepEqual(verifyRoute(read('workshop2d')).transitions,33);
    for(const name of ['workshop2d','sandbox2d']){
        reject(name,x=>{x.rows[1]=x.rows[0]});
        reject(name,x=>{x.rows[2][3]++});
        reject(name,x=>{x.rows.pop()});
    }
});

test('Sandbox compares measurements after ten steps in 36 live examples',()=>{
    const r=verifySand(read('sandbox2d'));
    assert.equal(r.selections,36);
    assert.equal(r.poses,184);
    assert.equal(r.values,736);
    reject('sandbox2d',x=>{x.rows[0][8]+=.1});
});

test('Pinball checks the full pose trace, including rotations',()=>{
    const r=verifyArc(read('pinball'));
    assert.equal(r.frames,320);
    assert.equal(r.poses,2699);
    reject('pinball',x=>rewrite(x,4,42));
    reject('pinball',x=>rewrite(x,7,NaN));
    for(const n of ['pinball','shooter']){
        reject(n,x=>{x.image.light=0});
        reject(n,x=>{x.image.visible=1000000});
        reject(n,x=>{x.image.rows++});
    }
});

test('Shooter requires the full input trace, batched layers and declared render exclusion',()=>{
    const r=verifyShooter(read('shooter'));
    assert.equal(r.frames,371);
    assert.equal(r.score,1800);
    reject('shooter',x=>rewrite(x,370*12+1,0));
    reject('shooter',x=>rewrite(x,20*12+10,Infinity));
    reject('shooter',x=>{x.instances.layers[0][1]=0});
    reject('shooter',x=>{x.instances.submissions=x.instances.combined});
    reject('shooter',(_,r)=>{r.diagnostics=r.diagnostics.filter(code=>code!=='PS191')});
});
