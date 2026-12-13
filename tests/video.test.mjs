import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play} from '../tools/runtime.mjs';

const fixture='../Validation/Fixtures/video';
test('Silent RenderTexture video, C# events, TimeSpan, seek, pause and frame step match the simulator trace at six rates',()=>{
    const code=readFileSync('Validation/Interop/VideoTrace.js','utf8');
    for(const rate of [15,24,30,60,90,120]){
        const app=play(fixture),s=app.state,lines=[];
        const before=runInNewContext(code+'\n;polyExtension.beforeTick',{print:value=>lines.push(value)});
        for(let i=0;i<300&&!lines.length;i++){
            before(s,frame=>s.spatial.update(frame));
            app.tick(1,1/rate);
        }
        assert.match(lines[0]||'',/silent video PASS/,rate+' Hz');
        assert.deepEqual(app.audio,[]);
    }
});
test('Frame clamping, loop boundaries, stop and timed restart',()=>{
    const app=play(fixture),s=app.state,probe=app.script('VideoProbe'),v=probe.player;
    const cmd=(name,...args)=>s.video.call(v.$type,name,v,args);
    app.tick(4);
    cmd('set_frame',9999);app.tick();assert.equal(v.frame,89);
    app.tick(3);assert.equal(v.isPlaying,false);assert.equal(v.time,v.length);
    cmd('Play');app.tick();assert.equal(v.frame,0);
    cmd('set_isLooping',true);cmd('set_time',-1);app.tick();assert.equal(v.frame,0);
    app.tick(184);assert.ok(v.isPlaying&&v.frame<4);
    cmd('Stop');app.tick();assert.ok(!v.isPrepared&&!v.isPlaying&&!v.isPaused);
    assert.equal(v.time,0);
    cmd('Play');app.tick(4);assert.equal(probe.ready,2);
});
test('Shader lookup, material texture identity and renderer rebinding',()=>{
    const app=play(fixture),s=app.state,p=app.script('VideoProbe');
    app.tick(2);
    assert.equal(s.call('Shader','Find',null,['Unknown/NoShader']),null);
    const lit=s.call('Shader','Find',null,['Universal Render Pipeline/Lit']);
    assert.equal(lit.lit,true);
    const material=s.call('Renderer','get_material',p.surface,[]);
    assert.equal(s.call('Material','get_mainTexture',material,[]),p.player.targetTexture);
    const rt=s.call('RenderTexture','.ctor',null,[64,32,0]);
    s.call('RenderTexture','Create',rt,[]);
    const old=p.player.targetTexture.id;
    s.call('Video.VideoPlayer','set_targetTexture',p.player,[rt]);
    assert.equal(s.video.outputs.has(old),false);
    assert.equal(s.video.outputs.get(rt.id),p.player.id);
    s.call('RenderTexture','Release',rt,[]);
    assert.equal(s.video.outputs.size,0);
});
