import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const type='CustomRenderTexture',manager=type+'Manager';
const sheet={assets:{},materials:{}};
function scene({customTextures=sheet,textureInfo={},targets={},program=[],compute={shaders:{}},adapter={}}={}){
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],nodes:[{id:1,name:'Surface'}],
        collections:true,pixels:true,targets,customTextures,textureInfo,compute},program,adapter);
    const create=(w=4,h=3)=>s.call(type,'.ctor',null,[w,h,0,1],null);
    const run=(t,name,...args)=>s.call(type,name,t,args);
    const rt=(t,name,...args)=>s.call('RenderTexture',name,t,args);
    const manage=(name,...args)=>s.call(manager,name,null,args);
    const tick=(n=1)=>{for(let i=0;i<n;i++)s.tick(1/60)};
    const destroy=t=>s.call('Object','Destroy',null,[t]);
    const read=t=>Array.from(s.targets.data(t).slice(0,4));
    return {s,create,run,rt,manage,tick,destroy,read};
}

test('Custom texture initialization is deferred, respects later color and keeps the active target',()=>{
    const {s,create,run,rt,tick,read}=scene();
    const t=create(),other=s.targets.make([1,1,0,0]);
    assert.ok(s.matches(t,'RenderTexture')&&s.matches(t,'Texture'));
    rt(null,'set_active',other);
    run(t,'set_initializationMode',2);
    run(t,'set_updateMode',2);
    run(t,'Initialize');
    run(t,'set_initializationColor',{r:1,g:.25,b:.5,a:0});
    const c=run(t,'get_initializationColor');c.r=0;
    assert.equal(run(t,'get_initializationColor').r,1);
    assert.ok(!t.cpu);
    tick();
    assert.deepEqual(read(t),[255,64,128,0]);
    assert.equal(rt(null,'get_active'),other);
    run(t,'set_initializationColor',{r:.2,g:.4,b:.8,a:1});tick();
    assert.deepEqual(read(t),[255,64,128,0]);
    run(t,'set_initializationMode',1);tick();
    assert.deepEqual(read(t),[51,102,204,255]);
    assert.throws(()=>create(1025,1),/1024/);
});

test('Set and GetUpdateZones copy structures, release double buffers on a resize and retire both allocations on destruction',()=>{
    const {s,create,run,rt,tick,destroy}=scene();
    const t=create(),z=s.zero('CustomRenderTextureUpdateZone');
    z.updateZoneCenter.x=1;z.updateZoneSize.y=3;z.needSwap=true;z.passIndex=-1;z.rotation=44;
    run(t,'SetUpdateZones',[z]);
    z.updateZoneSize.y=0;
    const out=[null,null];
    run(t,'GetUpdateZones',out);
    assert.equal(out.length,1);assert.equal(out[0].rotation,44);
    assert.equal(out[0].updateZoneSize.y,3);out[0].updateZoneSize.y=7;
    run(t,'GetUpdateZones',out);
    assert.equal(out[0].updateZoneSize.y,3);
    run(t,'ClearUpdateZones');run(t,'GetUpdateZones',out);
    assert.equal(out.length,0);
    assert.equal(run(t,'GetDoubleBufferRenderTexture'),null);
    run(t,'set_doubleBuffered',true);
    const other=run(t,'GetDoubleBufferRenderTexture');
    assert.equal(other.width,t.width);assert.notEqual(t,other);
    rt(t,'Release');assert.ok(other.$dead);
    rt(t,'set_width',16);run(t,'EnsureDoubleBufferConsistency');
    const spare=run(t,'GetDoubleBufferRenderTexture');
    assert.equal(spare.width,16);assert.ok(!spare.$dead);
    destroy(t);tick();
    assert.ok(t.$dead&&spare.$dead);
    assert.equal(Object.keys(s.targets.pool).length,0);
});

test('Manager reports live assets and dispatch requests without rendering inside an event',()=>{
    const history=[];
    const {create,run,manage,tick,destroy}=scene({program:[(_,args)=>history.push(args.slice())]});
    const callback={id:0};
    for(const event of ['textureLoaded','initializeTriggered','updateTriggered','textureUnloaded'])manage('add_'+event,callback);
    const t=create(),items=[];
    run(t,'Initialize');run(t,'Update',3);
    assert.equal(history.length,3);assert.equal(history[2][1],3);assert.equal(history[0][0],t);
    assert.equal(t.steps,3);assert.ok(!t.cpu);
    manage('GetAllCustomRenderTextures',items);assert.equal(items.length,1);assert.equal(items[0],t);
    manage('remove_updateTriggered',callback);
    run(t,'Update');tick();
    assert.equal(history.length,3);assert.equal(t.steps,0);
    destroy(t);tick();
    assert.equal(history.length,4);assert.equal(history[3][0],t);
    manage('GetAllCustomRenderTextures',items);assert.equal(items.length,0);
    assert.throws(()=>run(t,'Initialize'),/Missing custom/);
});

test('Chained imported textures initialize producers first, apply component multiplication and preserve a single public handle',()=>{
    const info={width:2,height:2,target:true,dimension:2,volumeDepth:1,graphicsFormat:8,format:0};
    const {s,tick,read,manage,run}=scene({textureInfo:{dest:{...info},src:{...info}},
        customTextures:{assets:{dest:{initializationTexture:'src',initializationColor:[.5,1,1,.25]},
            src:{initializationColor:[1,0,.2,1]}}}});
    const t=s.decode({$texture:'dest'}),src=s.visual.texture('src');
    const items=[];
    manage('GetAllCustomRenderTextures',items);
    assert.equal(items.length,2);assert.equal(run(t,'get_initializationTexture'),src);
    assert.equal(t.$type,type);
    tick();
    assert.deepEqual(read(src),[255,0,51,255]);assert.deepEqual(read(t),[128,0,51,64]);
    assert.notEqual(t.cpu,src.cpu);
    run(src,'set_initializationColor',{r:0,g:1,b:.4,a:1});
    run(t,'Initialize');run(src,'Initialize');tick();
    assert.deepEqual(read(t),[0,255,102,64]);
});

test('A missing compute backend never reports a successful material dispatch',()=>{
    const {s,create,run,tick}=scene({customTextures:{assets:{},materials:{
        0:{kernel:'p',passes:1,values:{},name:'Paint',keywords:[]}
    }},compute:{shaders:{p:{name:'Paint',keywords:[],enabled:[],kernels:{0:{name:'Paint',variants:{}}}}}}});
    const t=create();
    run(t,'set_updateMode',2);
    run(t,'set_material',s.decode({$material:{materialId:0,name:'Paint',color:[1,1,1,1]}}));
    run(t,'Update');
    assert.throws(()=>tick(),/compute device/);
});

test('Floating point initialization and chained shaders keep values beyond the display preview',()=>{
    const info={width:3,height:2,target:true,dimension:2,volumeDepth:1,graphicsFormat:52,format:11};
    const {s,tick}=scene({textureInfo:{a:{...info},b:{...info}},customTextures:{assets:{
        b:{initializationTexture:'a',initializationColor:[.5,2,.25,1]},
        a:{initializationColor:[8.125,-.25,.001953125,.333]}
    }}});
    const image=id=>new Float32Array(s.visual.texture(id).computePixels.buffer);
    tick();
    assert.deepEqual(Array.from(image('a')),Array(6).fill([8.125,-.25,.001953125,Math.fround(.333)]).flat());
    assert.deepEqual(Array.from(image('b')),Array(6).fill([4.0625,-.5,.00048828125,Math.fround(.333)]).flat());
    assert.deepEqual(Array.from(s.visual.texture('a').cpu.slice(0,4)),[255,0,0,85]);
});

test('R16, RG32 and RGBA64 surfaces keep the exact normalized words when bound or read as float4',()=>{
    const init=[1/65535,2339/65535,32768/65535,55123/65535];
    const info={width:3,height:2,target:true,dimension:2,volumeDepth:1};
    for(const [format,n,id] of [[21,1,15],[22,2,16],[24,4,17]]){
        const {s,tick}=scene({textureInfo:{a:{...info,graphicsFormat:format}},
            customTextures:{assets:{a:{initializationColor:init}}}});
        tick();
        const a=s.visual.texture('a'),bind=s.compute.images.bind;
        const view=bind({name:'paint',kind:'r',dim:2},a);
        assert.equal(view.fields[0],id);
        assert.deepEqual(Array.from(new Uint16Array(view.data.buffer)),Array(6).fill([1,2339,32768,55123].slice(0,n)).flat());
        const slot=bind({name:'paint',kind:'w',dim:2,format:1},a,0,a);
        const target=new Float32Array(slot.data.buffer);
        assert.deepEqual(Array.from(target.slice(0,n)),init.slice(0,n).map(Math.fround));
        target[4]=.125;
        slot.commit();
        assert.equal(new Uint16Array(a.computePixels.buffer)[n],8192);
        if(n===1)assert.equal(a.channel[1],8192);
        assert.deepEqual(Array.from(new Uint16Array(a.computePixels.buffer).slice(-n)),[1,2339,32768,55123].slice(0,n));
    }
});

test('sRGB targets encode shader output once, retain alpha and supply linear values to writable images',()=>{
    const info={width:2,height:1,target:true,dimension:2,volumeDepth:1,graphicsFormat:4,sRGB:true};
    const {s,tick,read}=scene({textureInfo:{color:info},targets:{linear:true},
        customTextures:{assets:{color:{initializationColor:[.5,.125,.25,.5]}}}});
    tick();
    const a=s.visual.texture('color');
    assert.deepEqual(read(a),[188,99,137,128]);
    const slot=s.compute.images.bind({name:'paint',kind:'w',dim:2,format:1},a,0,a);
    const float=new Float32Array(slot.data.buffer);
    assert.ok(Math.abs(float[0]-.5)<.004);
    float.set([.003,.1,.9,.75]);
    slot.commit();
    assert.deepEqual(read(a),[10,89,243,191]);
    assert.deepEqual(Array.from(a.cpu.slice(4)),[188,99,137,128]);
    assert.equal(s.compute.images.bind({name:'paint',kind:'r',dim:2},a).fields[0],14);
});

test('A custom texture release cancels deferred requests and a new initialize is explicit in on-demand mode',()=>{
    const {create,run,rt,tick}=scene(),t=create();
    run(t,'set_updateMode',2);run(t,'set_initializationMode',2);
    run(t,'Initialize');run(t,'Update',2);
    rt(t,'Release');tick();
    assert.equal(rt(t,'IsCreated'),0);
    run(t,'Initialize');tick();assert.equal(rt(t,'IsCreated'),1);
});

test('Feedback targets initialize both surfaces and keep writable bindings scoped to their owner',()=>{
    const {s,create,run,tick,read}=scene();
    const a=create(),b=create();
    for(const t of [a,b]){
        run(t,'set_doubleBuffered',true);
        run(t,'set_initializationColor',{r:1,g:.5,b:0,a:.75});
    }
    tick();
    const back=run(a,'GetDoubleBufferRenderTexture');
    assert.deepEqual(read(a),[255,128,0,191]);
    assert.deepEqual(read(back),read(a));
    assert.notEqual(back.cpu,a.cpu);
    const apply=owner=>s.compute.images.bind({name:'paint',kind:'w',dim:2,format:1},back,0,owner);
    for(const other of [b,null,true,back])assert.throws(()=>apply(other),/enableRandomWrite/);
    const slot=apply(a);
    new Float32Array(slot.data.buffer)[0]=.25;
    slot.commit();
    assert.deepEqual(read(back),[64,128,0,191]);
    assert.deepEqual(read(a),[255,128,0,191]);
    run(a,'Initialize');
    tick();
    assert.equal(run(a,'GetDoubleBufferRenderTexture'),back);
    assert.deepEqual(read(back),read(a));
});
