import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play,polyScene} from '../tools/runtime.mjs';

function batch(){
    const app=play('../Validation/Fixtures/batch'),s=app.state;
    const p=s.find('Probe').scripts[0];
    app.tick();s.commands.begin();s.targets.passes();
    const run=(type,op,x,...a)=>s.call(type,op,x,a);
    const handle=run('Rendering.CommandBuffer','.ctor',null);
    const cmd=(key,...args)=>run('Rendering.CommandBuffer',key,handle,...args);
    const execute=()=>run('Graphics','ExecuteCommandBuffer',null,handle);
    const target=run('RenderTexture','.ctor',null,64,32,0,0);
    return {s,p,cmd,run,execute,target,handle};
}

test('mesh batches copy matrices, submesh arrays and property blocks at record time',()=>{
    const {s,p,cmd,target,execute,run}=batch();
    const a={...p.instances[0],m03:5},b={...p.instances[0],m03:9},c={...a,m03:12};
    const indices=[0,0,0],meshes=[p.mesh,p.mesh,p.mesh],transforms=[a,b,c];
    const block=run('MaterialPropertyBlock','.ctor',null);
    run('MaterialPropertyBlock','SetFloat',block,'_Power',.25);
    cmd('SetRenderTarget',target);
    cmd('Internal_DrawMultipleMeshes',transforms,meshes,indices,2,p.paint,0,block);
    a.m03=42;transforms[1]=null;indices[0]=1;meshes[1]=null;
    run('MaterialPropertyBlock','SetFloat',block,'_Power',1);
    assert.equal(s.commands.draws.length,0);
    execute();execute();
    const draws=s.commands.draws;
    assert.deepEqual(Array.from(draws,n=>[n.p.x,n.selectedSubmesh]),[[5,0],[9,0],[5,0],[9,0]]);
    for(const n of draws){
        assert.equal(n.drawMesh.mesh,p.mesh);
        assert.equal(n.onlyCamera.projection.target,target.id);
        const copy=run('MaterialPropertyBlock','.ctor',null);
        run('Renderer','GetPropertyBlock',n.components.MeshRenderer,copy);
        assert.equal(run('MaterialPropertyBlock','GetFloat',copy,'_Power'),.25);
    }
});

test('reject invalid ranges before the first mesh in a batch can be submitted',()=>{
    const {s,p,cmd,target,execute}=batch();
    cmd('SetRenderTarget',target);
    const many=(v,i,n=1)=>cmd('DrawMultipleMeshes',v,v.map(()=>p.mesh),i,n,p.paint,0,null);
    assert.throws(()=>many(p.instances,[],0));
    assert.throws(()=>many([p.instances[0]],[0],2));
    assert.throws(()=>many([p.instances[0]],[0],0));
    many(p.instances.slice(0,2),[0,50],2);
    assert.throws(execute);
    assert.equal(s.commands.draws.length,0);
});

test('queued update counts and render state change only subsequent draws and reset on resubmission',()=>{
    const {s,p,cmd,run,target,execute}=batch();
    const id=run('Rendering.RenderTargetIdentifier','.ctor',null,target);
    const count=()=>run('Texture','get_updateCount',target);
    const draw=()=>cmd('DrawMesh',p.mesh,p.instances[0],p.paint,0,0);
    cmd('SetRenderTarget',target);
    draw();
    cmd('SetGlobalDepthBias',-4,2);
    cmd('SetInstanceMultiplier',2);
    cmd('IncrementUpdateCount',id);
    draw();
    assert.equal(count(),0);
    execute();assert.equal(count(),1);
    execute();assert.equal(count(),2);
    const bias=()=>Array.from(s.commands.draws,n=>n.commandBias?[n.commandBias.slope,n.commandBias.units]:null);
    assert.deepEqual(bias(),[null,[2,-4],[2,-4],null,[2,-4],[2,-4]]);
    cmd('Clear');cmd('SetRenderTarget',target);
    cmd('SetInstanceMultiplier',0);draw();
    cmd('SetInstanceMultiplier',1);draw();
    s.commands.begin();execute();
    assert.deepEqual(bias(),[null]);
    assert.equal(count(),2);
});

test('a command bias adds to a renderer-list offset and restores a reused material exactly once',()=>{
    const js=readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/lens.js','utf8');
    const functions=js.slice(js.indexOf('function restoreListState'),js.indexOf('function applyListState'));
    const fn=runInNewContext(functions+';({biasOffset,restoreListState})',{vec2:class{constructor(x,y){this.x=x;this.y=y}}});
    const base={x:1,y:2},pass={polygonOffset:{x:3,y:7}};
    const item={pass,listBase:{polygonOffset:base}};
    fn.biasOffset(item,{slope:-2,units:4});
    assert.deepEqual([pass.polygonOffset.x,pass.polygonOffset.y],[1,11]);
    fn.restoreListState(item);
    assert.equal(pass.polygonOffset,base);
    fn.biasOffset(item,{slope:1,units:.25});
    assert.deepEqual([pass.polygonOffset.x,pass.polygonOffset.y],[2,2.25]);
    fn.restoreListState(item);assert.equal(pass.polygonOffset,base);
});

test('the fence backend exposes no native pointer when the Lens cannot synchronize GPU queues',()=>{
    const {run,cmd,handle}=batch();
    const env=polyScene({v:1,types:{},nodes:[],host:{}},[]);
    assert.equal(env.call('SystemInfo','get_supportsGraphicsFence',null,[]),0);
    assert.equal(env.call('SystemInfo','get_supportsAsyncCompute',null,[]),0);
    assert.equal(run('Graphics','CreateGPUFenceImpl',null,0,2),0);
    assert.equal(cmd('CreateGPUFence_Internal',0,2),0);
    assert.equal(handle.records.length,0);
    assert.throws(()=>run('Rendering.GraphicsFence','HasFencePassed_Internal',null,1));
    assert.throws(()=>cmd('WaitOnGPUFence_Internal',7,1));
    cmd('Dispose');
    assert.throws(()=>cmd('CreateGPUFence_Internal',0,1));
});

test('texture commands work without a primary camera or an enabled scene view',()=>{
    for(const assigned of [false,true]){
        const {s,p,cmd,target,execute,run}=batch();
        s.doc.camera=0;
        const main=s.cameras.all()[0];
        main.components.Camera.$enabled=false;
        if(assigned){
            run('Camera','set_targetTexture',main.components.Camera,target);
            main.projection.fov=51;
        }else {
            delete main.projection;
            s.cameras.invalidate();
        }
        const count=s.cameras.all().length;
        cmd('SetRenderTarget',target);
        cmd('DrawMesh',p.mesh,p.instances[0],p.paint,0,0,null);
        execute();
        const view=s.commands.draws[0].onlyCamera;
        assert.notEqual(view,main);
        assert.equal(view.projection.target,target.id);
        assert.equal(view.projection.aspect,2);
        assert.equal(view.projection.onlyDraws,true);
        if(assigned)assert.equal(view.projection.fov,51);
        assert.equal(main.components.Camera.$enabled,false);
        assert.equal(s.cameras.all().length,count);
        assert.ok(!s.targets.active);
    }
});
