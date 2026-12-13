import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play,polyScene,polyComfortProfile} from '../tools/runtime.mjs';

const scope='XR.Interaction.Toolkit.Locomotion.Comfort.';
const type=scope+'TunnelingVignetteController';
const origin=scope+'LocomotionVignetteProvider';
const parameters=scope+'VignetteParameters';
function create(){
    const s=polyScene({v:1,comfort:true,nodes:[{id:1,name:'View',visible:false,
        vignette:{enabled:true,type,inputs:[]}}]},[]);
    const c=s.map[1].vignette;
    const newProvider=()=>s.call(origin,'.ctor',null,[]);
    const start=x=>s.call(type,'BeginTunnelingVignette',c,[x]);
    const end=x=>s.call(type,'EndTunnelingVignette',c,[x]);
    return {s,c,newProvider,start,end};
}

test('An active effect follows unscaled time, stays reversible and keeps references to provider settings',()=>{
    const {s,c,newProvider,start,end}=create();
    const slow=newProvider(),strong=newProvider();
    const identity=s.call(type,'get_currentParameters',c,[]);
    const settings=s.call(parameters,'.ctor',null,[]);
    settings.easeInTime=.2;settings.easeOutTime=.4;settings.apertureSize=.2;
    strong.overrideParameters=settings;strong.overrideDefaultParameters=1;
    s.time.timeScale=0;
    start(slow);start(strong);s.tick(.1);
    assert(Math.abs(identity.apertureSize-.6)<1e-6);
    assert.equal(s.time.time,0);
    s.tick(.1);
    assert(Math.abs(identity.apertureSize-.2)<1e-6);
    end(strong);s.tick(.1);
    assert(Math.abs(identity.apertureSize-.4)<1e-6);
    start(strong);s.tick(.1);
    settings.apertureSize=.45;settings.vignetteColor.r=.9;
    s.tick(.1);
    assert.equal(identity.apertureSize,.45);
    assert.equal(s.comfort.effect().color[0],.9);
    assert.equal(c.currentParameters,identity);
    c.$enabled=false;s.tick(.1);
    assert.equal(s.comfort.effect(),null);
    c.$enabled=true;
    end(slow);end(strong);
    for(let i=0;i<6;i++)s.tick(.1);
    assert.equal(s.comfort.effect(),null);
    assert.equal(c.states.size,0);
    assert.equal(identity.apertureSize,1);
});

test('Live vignette follows Unity-supplied parameters with no local locomotion provider or running script',()=>{
    const row=[true,.42,.19,.07,[0,0,0,.4],[.1,.5,.7,.8]];
    const s=polyScene({v:1,comfort:true,nodes:[{id:1,name:'View',visible:false,vignette:{type,live:row}}]},[]);
    assert.equal(s.comfort.effect().aperture,.42);
    s.map[1].liveOptions=[false];
    assert.equal(s.comfort.effect(),null);
    s.map[1].liveOptions=[true,.23,.12,0,row[4],row[5]];
    assert.equal(s.comfort.effect().aperture,.23);
    s.enable(s.map[1],false);
    assert.equal(s.comfort.effect(),null);
    s.enable(s.map[1],true);
    s.map[1].liveOptions=[true,.33,.3,0,[],[]];
    assert.throws(()=>s.comfort.effect(),/Invalid live vignette/);
});

test('Aperture, vertical shift, two colors and alpha falloff stay bounded at wide and tall aspect ratios',()=>{
    for(const [width,height] of [[16,9],[9,16],[1,1]])for(const aperture of [0,.2,.5,.99,1]){
        const state={aperture,offset:.15,feather:.1,color:[1,0,0,1],blend:[0,0,1,1]};
        const {rings,shift}=polyComfortProfile(state,width,height);
        const outer=Math.hypot(width,height+shift);
        assert.equal(rings.length,7);
        assert(Math.abs(rings[0].radius-outer*aperture)<1e-6);
        assert.equal(shift,height*.15);
        assert.equal(rings[0].rgba[3],0);
        assert(rings.at(-1).radius>=outer);
        assert.equal(rings.at(-1).rgba[2],1);
        for(let i=0;i<rings.length;i++){
            const row=rings[i];
            assert(Number.isFinite(row.radius)&&row.radius>=0);
            assert(row.rgba.every(x=>x>=0&&x<=1));
            if(i>0){
                assert(row.radius>=rings[i-1].radius-1e-8);
                assert(row.rgba[3]>=rings[i-1].rgba[3]-1e-8);
            }
        }
    }
});

test('Unity Play Mode clock replays a custom provider and XRI controller across 72 captured frames',()=>{
    const a=play('../Validation/Fixtures/comfort');
    const comfortData=JSON.parse(readFileSync('Validation/Fixtures/comfort/reference.json','utf8'));
    const lines=[];
    const before=runInNewContext(readFileSync('Validation/Interop/ComfortTrace.js','utf8')+';polyExtension.beforeTick',
        {comfortData,print:x=>lines.push(x)});
    assert.equal(comfortData.rows.length,72);
    assert(comfortData.rows.some(r=>r.scale===0&&r.size<.32));
    for(let i=0;i<74;i++){
        before(a.state);
        a.tick();
    }
    assert.equal(a.script('ComfortProbe').checks,7);
    assert.deepEqual(a.logs,[]);
    assert.match(lines.at(-1),/72 frames with overlap, pause and reversal PASS$/);
    assert.equal(a.state.comfort.effect(),null);
});
