import test from 'node:test';
import assert from 'node:assert/strict';
import {Script,createContext} from 'node:vm';
import {readFileSync} from 'node:fs';
import {play} from '../tools/runtime.mjs';

// Use the real Preview mixer. The only substitutes are host components
// and output queues, which have no audio device in the Node test runner.
const src=['sounds','soundstream'].map(f=>readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/'+f+'.js','utf8')).join('\n')
const mix=new Script(src+'\n;({polyLensSounds,polySoundStream,polyPreviewSound})').runInNewContext({vec3:class{constructor(x,y,z){Object.assign(this,{x,y,z})}}})
function device(){
    let frames=0,queued=0,level=0,open=0,peak=0;
    const controls=Array.from({length:4},()=>({control:{maxFrameSize:8192,
        getPreferredFrameSize:()=>frames,enqueueAudioFrame:(a,size)=>{
            if(size.x!==frames||size.y!==2)throw Error('shape');
            for(let i=0;i<2*size.x;i+=29)level=Math.max(level,Math.abs(a[i]));
            queued+=size.x;
        }}}));
    const tracks={$stream:{driver:mix.polySoundStream(mix.polyPreviewSound(),controls)}};
    const slots=new Map();
    const obj={createComponent(){
        peak=Math.max(peak,++open);
        return {spatialAudio:{},play(){},stop(){},destroy(){open--},pause(){},resume(){}};
    }};
    return {pump(world,game,dt){
        frames=Math.min(8192,Math.round(48000*dt));
        for(const source of game.voices){
            if(!slots.has(source))slots.set(source,{obj});
            mix.polyLensSounds(slots.get(source),source.$node,world,tracks,true);
        }
        world.sounds.analysis.flush();
    },measure:()=>({queued,level,open,peak})};
}

const trace=new Script(readFileSync('Validation/Interop/EchoTrace.js','utf8')+';polyExtension.beforeTick');

test('Echo Keys plays three rounds, a wrong note, replay and reset through real XRI input and audio paths',()=>{
    for(const hz of [[15],[24],[30],[60],[120],[15,24,90,30,8,72,60]]){
        const events=[],mock=device(),before=trace.runInContext(createContext({print:t=>events.push(t)}));
        const {tick,state:s,script,logs}=play('echo-keys');
        const game=script('EchoKeys');
        let high=0;
        for(let i=0;i<11500&&!events.length;i++){
            const dt=1/hz[i%hz.length];
            before(s,p=>s.spatial.update(p));
            tick(1,dt);
            mock.pump(s,game,dt);
            high=Math.max(high,s.lastWork);
        }
        assert.match(events.at(-1)??'',/3 rounds, 12 answers, retry, replay, spectrum, ray and poke reset PASS$/);
        const data=mock.measure();
        assert.equal(data.open,0);
        assert(data.peak>=1&&data.peak<=4);
        assert(data.queued>300000&&data.level>.3&&data.level<=1);
        assert.equal(game.round,0);
        assert.equal(s.exceptionCount,0);
        assert(high<1000000);
        assert.deepEqual(logs,[]);
    }
});

test('Generated notes have the requested pitch and quiet endpoints, with no sound assets in the Lens',()=>{
    const {state:s,script,tick,doc}=play('echo-keys');
    assert.equal(doc.voices.clips.length,0);
    assert.equal(doc.voices.analysis,true);
    const g=script('EchoKeys');
    tick(33);
    assert(g.ready);
    const expected=[261.6256,329.6276,391.9954,440];
    for(let k=0;k<4;k++){
        const clip=g.voices[k].sound.clip;
        const data=new Array(clip.samples).fill(0);
        assert(s.call('AudioClip','GetData',clip,[data,0]));
        assert.equal(data.length,9600);
        assert.equal(data[0],0);
        assert(Math.abs(data.at(-1))<1e-3);
        // Harmonics create extra zero crossings. Measure the fundamental
        // independently of the bridge FFT with a Goertzel frequency sweep.
        let peak=0,best=0;
        for(let f=160;f<=960;f++){
            const weight=2*Math.cos(2*Math.PI*f/24000);
            let a=0,b=0;
            for(let i=0;i<data.length;i++){
                const next=data[i]+weight*a-b;
                b=a;a=next;
            }
            const power=a*a+b*b-weight*a*b;
            if(power>peak){peak=power;best=f}
        }
        assert(peak>600000);
        assert(Math.abs(best-expected[k])<.51);
    }
});
