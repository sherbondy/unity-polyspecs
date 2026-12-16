import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene} from '../tools/runtime.mjs';
import {verifyWorldText} from '../tools/world-text.mjs';

test('every signed world text observation must match its Unity reference',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/worldtext.json'));
    assert(verifyWorldText(proof)<=.00001);
    for(const change of [p=>p.comparison.count--,p=>p.comparison.sources={},p=>p.checkpoints.pop(),
        p=>p.diagnostics.push('PS339'),p=>p.comparison.reference=p.comparison.reference.slice(8),
        p=>{
            const bytes=Buffer.from(p.comparison.simulator,'base64');
            bytes.writeFloatLE(bytes.readFloatLE(109*4)+.0001,109*4);
            p.comparison.simulator=bytes.toString('base64');
        }]){
        const copy=structuredClone(proof);change(copy);
        assert.throws(()=>verifyWorldText(copy));
    }
});

function sample(){
    const chars=' ?ATo',metrics=[10,12,String.fromCharCode(...[5,7,9,10,7].map(v=>v+48)),{To:-1}];
    const glyphs=Array.from(chars,(c,i)=>c===' '?[0,0,0,0,0,0,0,0,0,0]:[0,7,5,8,i/5,0,(i+1)/5,0,i/5,1]);
    const atlas={glyphs:[glyphs],names:['Test'],line:[10,10,12,8],pixels:10,
        material:{name:'Font Material',materialId:0,texture:'ink',transparent:true,color:[1,1,1,1]}};
    const face={name:'Test',fontSize:10,lineHeight:12,ascent:8,dynamic:true,world:atlas,rows:{10:[metrics]}};
    const s=polyScene({v:1,nodes:[],fonts:[face],typography:true,worldText:true,mutableMeshes:[],
        legacyFont:0,characters:chars},[],{});
    const go=s.call('GameObject','.ctor',null,['Test']);
    const c=s.call('GameObject','AddComponent',go,[],'TextMesh');
    const n=c.$node,t=(key,v)=>s.call('TextMesh','set_'+key,c,[v]);
    const r=(key,...args)=>s.call('Renderer',key,n.components.MeshRenderer,args);
    const box=()=>r('get_localBounds');
    return {s,n,c,t,r,box};
}

test('the label is a mesh renderer, independent of the shared font and mutable across draw calls',()=>{
    const {s,n,c,t,r,box}=sample();
    const font=s.call('TextMesh','get_font',c,[]);
    assert.equal(r('get_sharedMaterial'),s.call('Font','get_material',font,[]));
    assert.equal(s.component(n,'MeshFilter'),null);
    t('text','To\nA');t('anchor',4);t('offsetZ',2);t('alignment',2);
    const b=box(),m=n.drawMesh.mesh;
    assert.equal(b.center.z,2);
    assert.equal(b.size.x,1.6);
    assert.equal(b.size.y,2.2);
    assert.equal(m.vertexCount,12);
    assert.equal(m.parts[0].indices.length,18);
    assert.equal(m.vertices[8].x,-.1);
    assert.equal(m.vertices[0].z,2);
    assert.equal(m.uv[0].x,.6);
    assert.equal(m.uv[0].y,0);
    assert.equal(m.uv[1].y,1);
    const topology=m.topology,revision=m.revision;
    s.tick(1/60);
    assert.equal(m.revision,revision);
    t('text','<color=#00ff00>ATo</color>');s.tick(1/60);
    assert.equal(m.topology,topology);
    assert(m.revision>revision);
    assert.deepEqual({...m.colors[0]},{r:0,g:1,b:0,a:1});
    t('text','A');s.tick(1/60);
    assert.equal(m.parts[0].indices.length,6);
    assert.equal(m.vertexCount,4);
    t('text','Ω');s.tick(1/60);
    assert(n.worldText.fallback);assert.equal(m.vertexCount,0);
    t('text','A');s.tick(1/60);assert(!n.worldText.fallback);
    s.call('Object','DestroyImmediate',null,[c]);
    assert.equal(s.component(n,'TextMesh'),null);
    assert(s.component(n,'MeshRenderer'));
    assert.equal(s.meshes.draws(n).length,0);
});

test('yield instructions retain their runtime type in checked reference arrays',()=>{
    const s=polyScene({v:1,nodes:[],valueContracts:true,types:{$elements:{'WaitForSeconds[]':['WaitForSeconds',0]}}},[],{});
    const items=s.boxes.tag(Array(2).fill(null),'WaitForSeconds[]');
    const pause=kind=>s.call(kind,'.ctor',null,[.125]);
    const wait=pause('WaitForSeconds');
    s.storeReference(items,0,wait);
    assert.equal(items[0],wait);
    assert.equal(wait.seconds,.125);
    s.storeReference(items,1,null);
    for(const type of ['WaitForFixedUpdate','WaitForEndOfFrame']){
        const other=pause(type);
        assert.equal(other.$type,type);
        assert.throws(()=>s.storeReference(items,0,other),err=>err.$type==='System.ArrayTypeMismatchException');
    }
});
