import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {polyScene} from '../tools/runtime.mjs';
import {verifySurface} from '../tools/surface-evidence.mjs';

test('a command viewport draws into a real signed Lens texture and the Unity readback is exact',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/replay-surface.json'));
    assert.equal(verifySurface(proof),0);
    const raw=Buffer.from(proof.comparison.simulator,'base64');
    raw.writeFloatLE(1,162*4);
    proof.comparison.simulator=raw.toString('base64');
    assert.throws(()=>verifySurface(proof),/Viewport/);
});

test('unsupported attachments fail explicitly and restore the previous color buffer',()=>{
    const s=polyScene({v:1,camera:1,types:{},targets:{},hasDisplay:true,commands:true,nodes:[{id:1,camera:true}]},[]);
    const target=()=>s.call('RenderTexture','.ctor',null,[8,8,16,0]);
    const before=target(),a=target(),b=target();
    s.targets.select(before);
    const execute=(args,sig)=>{
        const buffer=s.commands.call('Rendering.CommandBuffer','.ctor',null,[]);
        s.commands.call('Rendering.CommandBuffer','SetRenderTarget',buffer,args,'',sig);
        s.commands.execute(buffer);
    };
    const id=texture=>({$type:'Rendering.RenderTargetIdentifier',$struct:true,texture});
    assert.throws(()=>execute([[id(a),id(b)],id(b)],'RenderTargetIdentifier[]/RenderTargetIdentifier'),/Multiple simultaneous/);
    assert.throws(()=>execute([id(a),id(b)],'RenderTargetIdentifier/RenderTargetIdentifier'),/Separate depth/);
    assert.throws(()=>execute([id(a),1],'RenderTargetIdentifier/Int32'),/mip 0/);
    assert.throws(()=>execute([id(a),0,2],'RenderTargetIdentifier/RenderBufferLoadAction/RenderBufferStoreAction'),/multisample/);
    assert.equal(s.targets.active,before);
    assert.equal(s.targets.allocated,64);
});

test('a completed texture upload wins a decode race, retires a warm-up slot exactly once and supports resizing',()=>{
    const src=readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/lens.js','utf8');
    const code=src.slice(src.indexOf('    function upload(t,bytes)'),src.indexOf('    function texture(doc,id,item'));
    const textures={},waiting=[];
    const {upload,decodeAtlas,releaseTarget}=runInNewContext(code+';({upload,decodeAtlas,releaseTarget})',{
        textures,display:null,disposed:false,TextureFormat:{RGBA8Unorm:0},isNull:()=>false,
        ProceduralTextureProvider:{createWithFormat:(w,h)=>({getWidth:()=>w,getHeight:()=>h,control:{setPixels(){}}})},
        Base64:{decodeTextureAsync:(data,onload,onerror)=>waiting.push({onload,onerror})}
    });
    const doc={textures:{art:'encoded'}},t={id:'art',width:2,height:2},item={tex:'art',mat:{mainPass:{}}};
    let done=0;
    decodeAtlas(doc,'art',()=>done++).waiting.add(item);
    upload(t,new Uint8Array(16));
    const a=textures.art.asset;
    assert.equal(item.mat.mainPass.baseTex,a);
    waiting[0].onload('stale');
    waiting[0].onerror();
    assert.equal(textures.art.asset,a);
    assert.equal(done,1);
    t.width=4;
    upload(t,new Uint8Array(32));
    assert.equal(textures.art.asset.getWidth(),4);
    decodeAtlas(doc,'other',()=>done++);
    releaseTarget('other');
    waiting[1].onload('stale');
    assert.equal(textures.other,undefined);
    assert.equal(done,2);
});
