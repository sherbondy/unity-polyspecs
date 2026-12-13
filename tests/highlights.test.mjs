import test from 'node:test';
import assert from 'node:assert/strict';
import {play,polyMath,polyScene} from '../tools/runtime.mjs';
const {ar,color}=polyMath();
const fixture='../Validation/Fixtures/highlights';

test('A depth pass and a hand mask reuse one mesh with five independent finger channels',()=>{
    const {doc,state:s}=play(fixture);
    const n=s.find('Hand mask'),[depth,ink]=n.parts;
    assert.equal(depth.depthOnly,true);
    assert.equal(ink.pass,1);
    assert.equal(ink.highlight,2);
    assert.equal(ink.mesh,depth.mesh);
    assert.equal(Object.keys(doc.meshes).length,1);
    assert.equal(doc.textureInfo[ink.texture].width,100);
    const hand=s.call('Renderer','get_materials',s.component(n,'Renderer'),[])[1];
    for(const [i,rgba] of [[1,0,0,1],[0,1,0,1],[0,0,1,1],[1,1,0,1],[1,0,1,1]].entries()){
        const key=i?'_FingerColor_'+i:'_ThumbColor';
        assert.deepEqual([...ar(s.call('Material','GetColor',hand,[key]))],rgba);
    }
    assert.equal(s.call('Material','GetTexture',hand,['_CombinedFingerIndexHighlightMask']).id,ink.texture);
    s.call('Material','SetColor',hand,['_MainColor',color(.1,.2,.3,1)]);
    assert.deepEqual([...ar(ink.color)],[.1,.2,.3,1]);
    assert.deepEqual([...ar(depth.color)],[1,1,1,1]);
});

function split(){
    const {doc}=play(fixture);
    const template=doc.nodes.find(n=>n.name==='Hand mask');
    template.parts=template.parts.flatMap((p,slot)=>[0,1].map(()=>({...p,slot})));
    const s=polyScene(doc,[]),n=s.find('Hand mask');
    const call=(name,...args)=>s.call('Renderer',name,s.component(n,'Renderer'),args);
    const b=s.call('MaterialPropertyBlock','.ctor',null,[]);
    const block=(name,...args)=>s.call('MaterialPropertyBlock',name,b,args);
    return {s,n,call,block,b};
}

test('Material indices survive 16-bit chunking and update both copies of the final pass',()=>{
    const {s,n,call}=split();
    const shared=call('get_sharedMaterials'),local=call('get_materials');
    assert.equal(shared.length,2);
    assert.equal(local.length,2);
    assert.notEqual(shared[1],local[1]);
    assert.equal(n.parts[2].material,n.parts[3].material);
    s.visual.writeSlot(n,1,'_FingerColor_1',color(.1,.7,.5,.9));
    for(const p of n.parts.slice(2)){
        assert.deepEqual([...ar(s.visual.property(p,'_FingerColor_1'))],[.1,.7,.5,.9]);
    }
    call('set_sharedMaterials',shared);
    for(const [i,p] of n.parts.entries())assert.equal(p.material,shared[i>>1]);
    assert.deepEqual([...ar(shared[1].values['@_FingerColor_1'])],[0,1,0,1]);
});

// Compared in Unity with GetPropertyBlock(block), (block, 0) and (block, 1).
test('Renderer and indexed blocks can be read and cleared independently, including an empty block',()=>{
    const {n,call,block,b}=split();
    const test=(expected,any=true)=>{
        const received=[[],[0],[1]].map(args=>{
            call('GetPropertyBlock',b,...args);
            return [block('GetFloat','_GlobalPower'),block('GetFloat','_LocalPower')];
        });
        assert.deepEqual(received,expected);
        assert.equal(!!call('HasPropertyBlock'),any);
    };
    block('SetFloat','_GlobalPower',1);
    call('SetPropertyBlock',b);
    test([[1,0],[0,0],[0,0]]);
    block('Clear');block('SetFloat','_LocalPower',2);call('SetPropertyBlock',b,1);
    test([[1,0],[0,0],[0,2]]);
    assert.equal(n.parts[2].overrides['@_GlobalPower'],undefined);
    assert.equal(n.parts[3].overrides['@_LocalPower'],2);
    call('SetPropertyBlock',null);
    test([[0,0],[0,0],[0,2]]);
    block('Clear');call('SetPropertyBlock',b,1);
    test([[0,0],[0,0],[0,0]]);
    call('SetPropertyBlock',null,1);
    test([[0,0],[0,0],[0,0]],false);
});
