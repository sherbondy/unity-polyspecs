import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {compareCamera,verifyCamera,checks,views} from '../tools/rig-evidence.mjs';

const report=id=>JSON.parse(readFileSync('Validation/simulator/'+id+'.json'));
function rejects(proof,edit){
    const copy=structuredClone(proof);
    edit(copy,copy.comparison);
    assert.throws(()=>verifyCamera(copy));
}

test('One signed replay per camera experiment, with the matching Unity sample, sources and API record',()=>{
    assert.equal(views.length,20);
    assert.equal(new Set(checks).size,26);
    const programs=new Set(),scenes=new Set();
    for(const id of checks){
        const p=report(id);
        assert.equal(p.label,id);
        verifyCamera(p);
        programs.add(p.packageSha256);
        if(views.includes(id))scenes.add(p.comparison.scene);
        rejects(p,x=>x.signatureVerified=false);
        rejects(p,x=>x.packageBytes=25_000_001);
        rejects(p,x=>x.warningCount=1);
        rejects(p,x=>x.usage.reached=0);
        rejects(p,x=>x.usage.entered=x.methods+1);
        rejects(p,x=>x.checkpoints.pop());
        rejects(p,(_,q)=>delete q.sources[Object.keys(q.sources)[0]]);
        rejects(p,(_,q)=>q.simulator=q.simulator.slice(1));
    }
    assert.equal(programs.size,checks.length);
    assert.equal(scenes.size,20);
});

test('Frame order, live camera, actual image samples and measured error must agree with the recorded totals',()=>{
    const p=report('cameras16');
    const r=verifyCamera(p);
    assert.equal(r.views,6);
    assert.equal(r.selection,6);
    rejects(p,(_,q)=>q.reference[0].frame=3);
    rejects(p,(_,q)=>q.simulator[2].views.pop());
    rejects(p,(_,q)=>q.simulator[0].image.opaque=0);
    rejects(p,(_,q)=>q.simulator[2].image.max=q.simulator[2].image.min);
    rejects(p,(_,q)=>q.simulator[1].views[1].active='wrong');
    rejects(p,(_,q)=>q.reference[0].views[1].rotation.w+=5);
    rejects(p,(_,q)=>q.simulator[0].views[0].position.z+=.5);
    rejects(p,(_,q)=>q.results.matched++);
    rejects(p,(_,q)=>q.results.peaks.viewport=2);
    rejects(p,(_,q)=>q.scene=report('cameras01').comparison.scene);
});

test('Each view is measured separately from camera selection, respecting quaternion equivalence',()=>{
    const a=report('cameras16').comparison.reference[1].views[0];
    const check=(edit,chosen=true,matched=false)=>{
        const b=structuredClone(a);edit(b);
        const actual=compareCamera(a,b);
        assert.equal(actual.chosen,chosen);assert.equal(actual.matched,matched);
    };
    check(b=>{for(const key in b.rotation)b.rotation[key]*=-1},true,true);
    check(b=>b.channels^=1,false);
    check(b=>b.name+='1',false);
    check(b=>b.ortho=!a.ortho,false);
    check(b=>b.active+='1',false);
    check(b=>b.viewport[2]+=.0002);
    check(b=>b.aspect+=.0002);
    check(b=>b.lens+=.26);
    check(b=>b.near+=.02);
    check(b=>b.far+=.02);
    check(b=>b.position.x+=.009,true,true);
    check(b=>{b.position.x+=.008;b.position.z+=.008});
    check(b=>b.rotation={x:0,y:0,z:0,w:1});
    const ortho={...a,ortho:true};
    assert.equal(compareCamera(ortho,{...ortho,lens:a.lens+.011}).matched,false);
});

test('Viewport depth, moving sky, occlusion and separate car controls cannot be inferred from a pass message',()=>{
    rejects(report('windows'),(_,q)=>q.simulator[5]=q.simulator[4]);
    rejects(report('sky'),(_,q)=>q.simulator[2][12]+=10);
    rejects(report('sky'),(_,q)=>q.reference[1][0]--);
    rejects(report('crew'),(_,q)=>q.simulator[54]--);
    const drive=report('drive');
    for(const index of [1,13,22,46,76])rejects(drive,(_,q)=>q.simulator[index]=0);
    rejects(drive,(_,q)=>q.intervals[1]=0);
    const magnets=report('magnets');
    rejects(magnets,(_,q)=>q.switches[4]=1);
    rejects(magnets,(_,q)=>q.simulator[2]=q.simulator[1]);
    rejects(magnets,(_,q)=>q.intervals.length=10);
});

test('A vehicle must agree on positions, spin, contact, slip and grip using independent tolerances',()=>{
    const p=report('axle');
    verifyCamera(p);
    for(const [index,delta] of [[2,.01],[26+1,.004],[26+13,3],[26+15,1],[26+28,100],[26+30,.002],[881,.01]]){
        rejects(p,(_,q)=>{
            const bytes=Buffer.from(q.simulator,'base64');
            const pos=index*4;
            bytes.writeFloatLE(bytes.readFloatLE(pos)+delta,pos);
            q.simulator=bytes.toString('base64');
        });
    }
});
