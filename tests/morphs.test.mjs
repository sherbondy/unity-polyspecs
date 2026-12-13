import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath,decode} from '../tools/runtime.mjs';

const M=polyMath(),{v,vec,rotate,len,sub}=M;
const fixture='../Validation/Fixtures/morphs';
const unpack=x=>Buffer.from(x,'base64');

test('Two sparse blend shapes agree with Unity BakeMesh across material seams before and after skinning',()=>{
    const {state:s,doc}=play(fixture);
    const reference=JSON.parse(readFileSync('Validation/Fixtures/morphs/reference.json'));
    let max=0,count=0;
    for(const {name,w,vertices} of reference){
        const node=s.find(name);
        for(const [i,part] of node.parts.entries()){
            const def=doc.meshes[part.mesh],base=decode(def),dst=base.vertices.slice();
            const targets=s.morphs.prepare(def.morph,dst.length/8,unpack);
            s.morphs.deform(dst,base.vertices,targets,[w,30]);
            for(let j=0;j<4;j++){
                let p=v(dst[j*8],dst[j*8+1],-dst[j*8+2]);
                if(node.skin){
                    assert.equal(base.skin.weights[4*j],1);
                    p=rotate(s.map[node.skin.bones[0]].q,p);
                }
                const residual=len(sub(p,vec(vertices[i*2+j])));
                max=Math.max(max,residual);
                assert.ok(residual<.00002,name+' '+w+' vertex '+j+' error '+residual);
                count++;
            }
        }
    }
    assert.equal(count,112);assert.ok(max>0);
});
test('Clip tracks, direct C# writes and clones do not share mutable blend weights',()=>{
    const app=play(fixture),s=app.state,g=app.script('MorphProbe');
    app.tick(30);
    assert.ok(Math.abs(g.driven.$node.morph.weights[0]-50)<.001);
    app.tick(27);
    const clone=s.duplicate(g.pad.$node,[]);
    assert.equal(g.catalog,1);assert.equal(g.reported,82);
    assert.equal(g.skinned.$node.morph.weights[0],18);
    assert.equal(clone.morph.weights[0],82);
    s.morphs.set(clone,0,25);assert.equal(g.pad.$node.morph.weights[0],82);
    s.morphs.set(clone,0,NaN);assert.equal(clone.morph.weights[0],25);
    assert.deepEqual(app.logs,['PolySpecs blend shape weights PASS']);
});
test('Sparse blend shape stream checks vertex ordering, index range and stride',()=>{
    const {state:s}=play(fixture);
    for(const bytes of [[1],[4,0],[1,0,1,0],[2,0,1,0]]){
        const shape={sets:[[{weight:100,p:0,n:0,delta:Buffer.from(bytes).toString('base64')}]]};
        assert.throws(()=>s.morphs.prepare(shape,4,unpack),/Invalid blend shape/);
    }
});
