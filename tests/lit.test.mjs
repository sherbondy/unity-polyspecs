import test from 'node:test';
import assert from 'node:assert/strict';
import {decode,play,polyForward,polyMath,polyScene,polyTangents} from '../tools/runtime.mjs';

const fixture='../Validation/Fixtures/lit';
const {ar,q,v,rotate,color}=polyMath();
const near=(a,b,delta=1e-6)=>assert.ok(Math.abs(a-b)<delta,`${a} vs ${b}`);
const identity={column0:q(1,0,0,0),column1:q(0,1,0,0),column2:q(0,0,1,0),column3:q(0,0,0,1)};

test('A Unity material instance and its sibling retain independent metallic, AO, gloss and normal properties',()=>{
    const app=play(fixture),s=app.state;
    const sample=s.find('Material instance'),sibling=s.find('Override block');
    const material=n=>s.call('Renderer','get_sharedMaterial',s.component(n,'Renderer'),[]);
    const base=material(sample);
    assert.equal(material(sibling),base);
    app.tick(60);
    assert.equal(app.script('LitProbe').checks,7);
    assert.deepEqual(app.logs,[]);
    assert.notEqual(material(sample),base);
    assert.equal(material(sibling),base);
    const a=sample.parts[0],b=sibling.parts[0];
    near(a.roughness,.17);near(b.roughness,.65);near(base.roughness,.82);
    near(a.material.values['@_BumpScale'],.65);
    near(b.overrides['@_BumpScale'],1.25);
    near(base.values['@_BumpScale'],1);
    near(a.material.values['@_OcclusionStrength'],.55);
    near(b.overrides['@_EmissionColor'].b,.75);
    assert.equal(s.find('Transmission').parts[0].transparent,true);
    const masks=s.find('Cutout').parts[0].values;
    near(masks['@_Cutoff'],.39);
    assert.equal(masks['@_AlphaClip'],1);
    const id=app.doc.shaderProperties._OcclusionStrength;
    assert.equal(typeof id,'number');
    const revision=b.mapVersion;
    s.call('Material','SetFloat',base,[id,.26]);
    assert.ok(b.mapVersion>revision);
    near(base.values['@_OcclusionStrength'],.26);
    near(a.material.values['@_OcclusionStrength'],.55);
    s.call('Renderer','SetPropertyBlock',s.component(sibling,'Renderer'),[null]);
    near(b.roughness,.82);
});

test('Mirrored UVs reverse tangent handedness exactly once, including the derived run-time stream',()=>{
    const {state:s,doc}=play(fixture);
    const def=name=>doc.meshes[s.find(name).parts[0].mesh];
    assert.equal(def('Unmapped').tangent,undefined);
    assert.equal(def('Red green'),def('Derived tangent'));
    for(const label of ['Red green','Alpha green','Derived tangent','Mirrored tangent']){
        const expected=label==='Mirrored tangent'?-1:1;
        const {vertices,indices,tangent}=decode(def(label));
        const derived=polyTangents(vertices,indices);
        for(let i=0;i<4;i++){
            near(tangent[i*4],expected);
            near(tangent[i*4+3],expected);
            for(let k=0;k<4;k++)near(tangent[i*4+k],derived[i*4+k]);
            near(vertices[i*8+5]*tangent[i*4]*tangent[i*4+3],1);
        }
        assert.equal(Buffer.from(def(label).tangent,'base64').length,16);
        const flat=vertices.map((x,i)=>i%8>=6?0:x);
        assert.ok(polyTangents(flat,indices).every(Number.isFinite));
    }
    const d=def('Red green');
    for(const tangent of ['',Buffer.alloc(16).toString('base64'),Buffer.alloc(17).toString('base64')])
        assert.throws(()=>decode({...d,tangent}),/tangent/);
});

test('Scene-space lighting preserves origin and reflected Z, caches rows and retires a disabled source',()=>{
    const {state:s,doc}=play(fixture),light=s.find('Raking light'),card=s.find('Transmission');
    const frame=polyForward(polyMath(),doc.forward,q);
    const item={},pass={};
    const present=(swap=false,view=identity)=>{
        frame.begin(s,view);frame.apply(s,item,pass,card,swap);
    };
    present(true);
    const axis=pass.axisX,power=pass.power0,original=pass.lamp0;
    const dir=rotate(s.world(light).q,v(0,0,-1));
    near(original.x,dir.x);near(original.y,dir.y);near(original.z,dir.z);
    near(power.x,1.4);near(power.w,0);
    present();
    assert.equal(pass.axisX,axis);assert.equal(pass.power0,power);
    present(false,{...identity,column3:q(12,-3,9,1)});
    near(pass.axisX.w,12);near(pass.axisY.w,-3);near(pass.axisZ.w,-9);
    const apply=(method,value)=>s.call('Light',method,s.component(light,'Light'),[value]);
    apply('set_color',color(1,.5,.25,1));apply('set_intensity',2);
    present();
    near(pass.power0.y,.42808228);
    apply('set_cullingMask',0);present();near(pass.lamp0.w,0);
    apply('set_cullingMask',-1);apply('set_type',0);apply('set_range',5);
    apply('set_spotAngle',56);apply('set_innerSpotAngle',24);present();
    near(pass.power0.w,1/25);
    near(pass.cone0.w,-Math.cos(28*Math.PI/180)/(Math.cos(12*Math.PI/180)-Math.cos(28*Math.PI/180)));
    light.light.enabled=false;present();near(pass.power0.z,0);
    light.light.enabled=true;present();
    s.dispose(light);present();near(pass.lamp0.w,0);
    assert.equal(s.lamps.has(light),false);
    assert.equal(s.lamps.size,2);
    const point=s.find('Point lamp');point.light.enabled=true;present();
    near(pass.lamp0.x,-.14);near(pass.power0.w,1/(.85*.85));
    const spot=s.find('Spot lamp');spot.light.enabled=true;present();
    near(pass.lamp1.z,-.71);near(pass.power1.w,1/(1.6*1.6));
    assert.ok(pass.cone1.w<0);
});

test('Forward pass clips per-layer lights and recomputes the closest four only when the draw moves',()=>{
    const {state:s,doc}=play(fixture),card=s.find('Transmission');
    const frame=polyForward(polyMath(),{...doc.forward,limit:4},q);
    const item={},pass={},point=s.find('Point lamp');
    point.light.enabled=true;point.light.range=50;
    const emitters=[];
    for(let i=0;i<5;i++){
        const raw=structuredClone(point.raw);
        raw.id=100+i;raw.p=[i,0,0];raw.light.enabled=true;raw.light.range=50;raw.light.intensity=.9;
        emitters.push(s.makeNode(raw));
    }
    point.light.enabled=false;
    const show=()=>{frame.begin(s,identity);frame.apply(s,item,pass,card,!item.probe)};
    s.move(card,v(.1,0,0));show();
    assert.ok(item.lamps.some(l=>l.position.x===0&&!l.directional));
    assert.ok(!item.lamps.some(l=>l.position.x===4&&!l.directional));
    s.move(card,v(4.1,0,0));show();
    assert.ok(item.lamps.some(l=>l.position.x===4&&!l.directional));
    emitters[4].light.mask=0;show();
    assert.ok(!item.lamps.some(l=>l.position.x===4&&!l.directional));
});

test('Measured mobile URP and Simulator cameras stay within their documented RGB envelopes',async()=>{
    const {readFileSync}=await import('node:fs');
    const {charts}=JSON.parse(readFileSync('Validation/forward.json','utf8'));
    assert.deepEqual(charts.map(c=>c.light),['directional','point','spot']);
    for(const chart of charts){
        assert.equal(chart.patches.length,12);
        assert.equal(chart.samples,972);
        const deltas=[];
        for(const p of chart.patches){
            assert.equal(p.unity.length,p.samples);
            assert.equal(p.simulator.length,p.samples);
            const errors=p.unity.flatMap((rgb,i)=>rgb.map((v,k)=>Math.abs(v-p.simulator[i][k])));
            near(p.mean,errors.reduce((a,b)=>a+b,0)/errors.length);
            assert.equal(p.max,Math.max(...errors));
            if(['RG','AG','Derived','Mirrored'].includes(p.name))assert.ok(p.max<=4);
            deltas.push(...errors);
        }
        assert.equal(deltas.length,chart.samples*3);
        assert.equal(chart.maxChannelError,Math.max(...deltas));
        near(chart.meanAbsoluteChannelError,deltas.reduce((a,b)=>a+b)/deltas.length);
        assert.ok(chart.meanAbsoluteChannelError<=1.5&&chart.maxChannelError<=20);
    }
});

test('Compiled material changes preserve a sibling and restore a disabled normal map on a flat mesh',()=>{
    const app=play(fixture),s=app.state;
    const item=s.find('Hot swap'),part=item.parts[0];
    const probe=app.script('LitProbe');
    assert.equal(app.doc.meshes[part.mesh].tangent,undefined);
    app.tick(2);
    assert.equal(probe.variants,4);
    const surface=part.material,other=s.find('Material instance').parts[0].material;
    assert.notEqual(surface,other);
    assert.equal(surface.shader,other.shader);
    assert.equal(surface.values['@_BumpMap'],other.values['@_BumpMap']);
    assert.equal(surface.queue,2010);
    assert.equal(part.customQueue,10);
    assert.equal(part.channels,15);
    near(surface.values['@_BumpScale'],.45);
    near(other.values['@_BumpScale'],.65);
    app.tick(10);
    assert.equal(probe.variants,6);
    assert.equal(part.channels,12);
    assert.equal(other.channels,15);
    near(part.roughness,.25);
    assert.equal(probe.types,5);
    near(part.overrides['@_Level'],.68);
    assert.equal(part.overrides['$i@_Quality'],3);
    assert.equal(surface.values['@_Quality'],undefined);
    app.tick(12);
    assert.equal(probe.variants,8);
    assert.equal(part.channels,15);
    assert.equal(part.overrides,undefined);
    assert.equal(part.material,surface);
    near(part.roughness,.17);
    near(surface.values['@_BumpScale'],.7);
    near(other.values['@_BumpScale'],.65);
    assert.deepEqual(app.logs,[]);
});
test('A malformed multi-type block cannot alias typed slots or mutate an applied snapshot',()=>{
    const {state:s}=play(fixture);
    const renderer=s.component(s.find('Override block'),'Renderer');
    const block=()=>s.call('MaterialPropertyBlock','.ctor',null,[]);
    const p=block(),back=block(),id=s.call('Shader','PropertyToID',null,['_Test']);
    const call=(x,name,...a)=>s.call('MaterialPropertyBlock',name,x,[id,...a]);
    const assign=(x,index)=>s.call('Renderer','SetPropertyBlock',renderer,[x,index]);
    const read=(x,index)=>s.call('Renderer','GetPropertyBlock',renderer,[x,index]);
    call(p,'SetInteger',-4);
    assert.ok(call(p,'HasProperty'));
    assert.equal(call(p,'HasFloat'),0);
    assert.equal(call(p,'GetInt'),0);
    call(p,'SetInt',8);
    call(p,'SetVector',q(.5,.8,.7,1));
    const original=s.find('Material instance').parts[0].values['@_BumpMap'];
    const map=s.visual.texture(original);
    call(p,'SetTexture',map);
    assign(p);
    s.call('MaterialPropertyBlock','Clear',p,[]);
    read(back);
    assert.ok(call(back,'HasInteger'));
    assert.ok(call(back,'HasVector'));
    assert.ok(call(back,'HasColor'));
    assert.ok(call(back,'HasInt'));
    assert.ok(call(back,'HasFloat'));
    assert.ok(call(back,'HasTexture'));
    assert.equal(call(back,'GetTexture'),map);
    assert.equal(call(back,'GetFloat'),8);
    assert.equal(call(back,'GetInteger'),-4);
    near(call(back,'GetVector').x,.5);
    call(back,'SetColor',color(.5,.4,.9,.35));
    near(call(back,'GetVector').x,.2140411);
    near(call(back,'GetVector').w,.35);
    assign(back,0);
    read(p);
    near(call(p,'GetVector').x,.5);
    assign(null,0);read(p,0);
    assert.equal(s.call('MaterialPropertyBlock','get_isEmpty',p,[]),1);
});
test('Eight exported line gradients agree with Unity over black and colored backgrounds',async()=>{
    const {readFileSync}=await import('node:fs');
    const samples=Buffer.from(JSON.parse(readFileSync('Validation/Fixtures/ribbons/reference.json')).samples,'base64');
    const r=play('../Validation/Fixtures/ribbons'),s=r.state;
    r.tick(3);
    const linear=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
    const display=x=>x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055;
    const round=x=>Math.round(x*255)/255;
    const stripes=[[1,.5,.25,1],[.55,.65,.35,.8],[.4,.35,.23,.5],[.22,.1,.28,.26]];
    let cursor=0,peak=0;
    for(const bg of [[0,0,0],[.08,.18,.25]])for(let i=0;i<8;i++){
        const n=s.find('Ray '+i),g=s.lines.geometry(n,v(0,0,-1)).vertices;
        assert.equal(n.parts[0].legacyLine,true);
        assert.equal(n.line.activeColor,!!(i%2));
        for(let x=4;x<512;x+=8){
            const t=(x+.5)/512;
            const channel=k=>g[k+8]*(1-t)+g[32+k]*t;
            const alpha=channel(3),tex=i>=6?stripes[Math.floor(x/128)]:[1,1,1,1];
            for(let k=0;k<3;k++){
                const source=channel(k)*alpha*linear(round(tex[k]));
                const out=source+linear(bg[k])*(1-alpha*alpha*round(tex[3]));
                const delta=Math.abs(samples[cursor++]-Math.round(255*display(Math.min(1,out))));
                peak=Math.max(peak,delta);
            }
        }
    }
    assert.equal(cursor,3072);
    assert.equal(cursor,samples.length);
    assert.ok(peak<=3,'Largest channel difference '+peak);
    assert.deepEqual(r.logs,[]);
});

test('Renderer blocks keep wrist vectors distinct from color fields and release local overrides',()=>{
    const {state:s}=play('../Validation/Fixtures/wrist');
    const grain=s.find('Grain'),hand=s.find('Wrist');
    const read=n=>s.call('Renderer','get_sharedMaterial',s.component(n,'Renderer'),[]);
    const material=read(grain);
    assert.equal(material,read(hand));
    const a=grain.parts[0],b=hand.parts[0];
    assert.equal(a.falloff,true);
    near(a.overrides['@_NoiseStrength'],.55);
    near(a.overrides['@_FadeCenter'].z,.03);
    near(a.overrides['@_FadeScale'].x,.88);
    assert.equal(b.overrides,undefined);
    const block=s.call('MaterialPropertyBlock','.ctor',null,[]);
    const assign=value=>s.call('Renderer','SetPropertyBlock',s.component(grain,'Renderer'),[value,0]);
    s.call('MaterialPropertyBlock','SetVector',block,['_FadeScale',q(2,3,4,0)]);
    assign(block);
    near(a.overrides['@_FadeScale'].x,2);
    assert.equal(a.overrides['@_NoiseStrength'],undefined);
    assign(null);
    near(a.overrides['@_FadeScale'].x,.88);
    near(s.call('Material','GetVector',material,['_FadeScale']).x,1);
    near(s.call('Material','GetFloat',material,['_NoiseStrength']),0);
});
test('Linear transparency preserves a visible panel over geometry in both the PNG and the measurements',async()=>{
    const {readFileSync}=await import('node:fs');
    const {createHash}=await import('node:crypto');
    const digest=filename=>createHash('sha256').update(readFileSync('Validation/Fixtures/lit/'+filename)).digest('hex');
    const read=name=>JSON.parse(readFileSync('Validation/forward'+name+'.json'));
    const rigid=read(''),linear=read('-layers');
    assert.equal(rigid.linearTransparency,false);
    assert.equal(linear.linearTransparency,true);
    assert.equal(linear.charts.length,3);
    for(const [index,chart] of linear.charts.entries()){
        const other=rigid.charts[index];
        assert.equal(chart.light,other.light);
        assert.equal(chart.unitySha256,digest(chart.light+'-unity.png'));
        assert.equal(chart.unitySha256,other.unitySha256);
        assert.equal(chart.simulatorSha256,digest(chart.light+'-layer.png'));
        assert.equal(other.simulatorSha256,digest(chart.light+'-simulator.png'));
        const deltas=[];
        for(const [j,p] of chart.patches.entries()){
            assert.deepEqual(p.unity,other.patches[j].unity);
            const errors=p.unity.flatMap((rgb,i)=>rgb.map((v,k)=>Math.abs(v-p.simulator[i][k])));
            if(p.name==='Transparent'){
                assert.ok(Math.max(...errors)<=3);
                assert.ok(p.mean<other.patches[j].mean);
            }
            near(p.mean,errors.reduce((a,b)=>a+b,0)/errors.length);
            assert.equal(p.max,Math.max(...errors));
            deltas.push(...errors);
        }
        assert.equal(deltas.length,2916);
        near(chart.meanAbsoluteChannelError,deltas.reduce((a,b)=>a+b,0)/deltas.length);
        assert.ok(chart.meanAbsoluteChannelError<1.5);
        assert.equal(chart.maxChannelError,Math.max(...deltas));
    }
});

test('Directional and spot projections include the light transform, dynamic cookie and URP layer mask',()=>{
    const s=polyScene({v:1,types:{},nodes:[
        {id:1,p:[2,3,-4],light:{type:'Directional',renderingLayerMask:2,urpCookieSize:[4,8],urpCookieOffset:[.5,-1]}},
        {id:2,p:[-1,2,-1],light:{type:'Point',renderingLayerMask:4}},
        {id:3,renderingLayerMask:2}],
        textureInfo:{paper:{format:4},mask:{format:1},stamp:{format:63},cube:{dimension:4,$type:'Cubemap'}}},[]);
    const sun=s.map[1],point=s.map[2],card=s.map[3];
    const frame=polyForward(polyMath(),{limit:2,cookies:1,pipeline:true,layers:true,linear:true,sky:[]},q);
    const item={},pass={},bound=[];
    const send=(n,name,value)=>s.call('Light','set_'+name,n.components.Light,[value]);
    const bind=(_,id,item,key)=>{pass[key]=id;bound.push(id)};
    const apply=()=>{
        frame.begin(s,identity);
        frame.apply(s,item,pass,card,!item.probe,bind,(_,image,alpha)=>{
            assert.equal(image.id,'cube');assert.equal(alpha,false);
            return {edge:16,asset:'atlas'+image.revision};
        });
    };
    send(sun,'cookie',s.visual.texture('paper'));
    apply();
    assert.deepEqual([...ar(pass.cookie0Info)],[1,0,0,1]);
    near(pass.cookie0X.x,.25);near(pass.cookie0X.w,-.625);
    near(pass.cookie0Y.y,.125);near(pass.cookie0Y.w,-.25);
    near(pass.lamp0.w,1);near(pass.lamp1.w,0);
    apply();assert.deepEqual(bound,['paper']);
    send(sun,'cookie',s.visual.texture('mask'));
    apply();assert.equal(pass.cookie0Map,'mask');
    assert.deepEqual([...ar(pass.cookie0Info)],[1,1,0,0]);
    send(sun,'type',0);send(sun,'spotAngle',90);
    send(sun,'cookie',s.visual.texture('stamp'));
    apply();assert.deepEqual([...ar(pass.cookie0Info)],[2,2,0,1]);
    near(pass.cookie0X.x,.5);near(pass.cookie0X.w,-1);
    near(pass.cookie0Z.z,1);near(pass.cookie0Z.w,4);
    s.turn(sun,q(0,1,0,0));apply();
    near(pass.cookie0X.x,-.5);near(pass.cookie0Z.w,-4);
    send(sun,'cookie',null);
    apply();near(pass.cookie0Info.x,0);assert.equal(pass.cookie0Map,null);
    card.renderingLayerMask=4;
    point.light.cookie='cube';
    const cube=s.visual.texture('cube');cube.revision=7;
    apply();near(pass.lamp0.x,-1);near(pass.lamp1.w,0);
    assert.deepEqual([...ar(pass.cookie0Info)],[3,0,.03125,0]);
    assert.equal(pass.cookie0Map,'atlas7');
    cube.revision++;apply();assert.equal(pass.cookie0Map,'atlas8');
    assert.equal(item.detailMaps.cookie0Map,null);
    send(point,'renderingLayerMask',8);apply();
    near(pass.lamp0.w,0);near(pass.cookie0Info.x,0);
});
test('Built-in light cookies follow per-axis size and alpha when changing the material light set',()=>{
    const nodes=[{id:1,light:{type:'Point'}},{id:2,light:{type:'Directional',cookie:'paper'}},{id:3}];
    const s=polyScene({v:1,types:{},nodes,textureInfo:{paper:{format:4}}},[]);
    const l=s.map[2];
    const frame=polyForward(polyMath(),{limit:2,cookies:1,sky:[],linear:true},q);
    const item={},pass={};
    const apply=()=>{
        frame.begin(s,identity);
        frame.apply(s,item,pass,s.map[3],!item.probe,(_,id,item,key)=>{pass[key]=id});
    };
    apply();near(pass.power0.w,0);assert.ok(pass.power1.w>0);
    assert.deepEqual([...ar(pass.cookie0Info)],[1,1,0,0]);
    s.call('Light','set_cookieSize2D',l.components.Light,[{x:2,y:5}]);apply();
    near(pass.cookie0X.x,.5);near(pass.cookie0Y.y,.2);
    l.light.enabled=false;apply();
    near(pass.cookie0Info.x,0);assert.equal(item.detailMaps.cookie0Map,null);
});

test('URP Forward tracks profile, sun, rendering layers and renderer overrides at a stationary draw',()=>{
    const type='Rendering.Universal.UniversalRenderPipelineAsset';
    const shared={type,mainLightRenderingMode:1,additionalLightsRenderingMode:1,maxAdditionalLightsCount:1,
        supportsSoftShadows:true,useRenderingLayers:true,supportsLightCookies:true,renderPaths:[0,2],defaultRenderer:0,
        cascade3Split:[.1,.3],cascade4Split:[.05,.2,.4],shadowCascadeCount:3};
    const quality={index:0,levels:[{pipeline:0},{pipeline:1},{pipeline:2},{pipeline:3}],pipelines:[
        shared,{...shared,maxAdditionalLightsCount:0,supportsSoftShadows:false,supportsLightCookies:false},
        {...shared,mainLightRenderingMode:0,additionalLightsRenderingMode:0,useRenderingLayers:false},
        {...shared,additionalLightsRenderingMode:2,maxAdditionalLightsCount:8}]};
    const s=polyScene({v:1,camera:1,types:{},host:{quality},textureInfo:{shade:{format:4}},
        nodes:[{id:1,camera:true,projection:{}},{id:2,light:{type:'Directional',intensity:.25}},
            {id:3,light:{type:'Directional',intensity:.5}},{id:4},
            ...Array.from({length:8},(_,i)=>({id:5+i,p:[i,0,-1],light:{range:20,intensity:2,renderingLayerMask:i===0?2:1}}))]},[]);
    const obj=s.map[4],item={},pass={};
    const frame=polyForward(polyMath(),{limit:9,cookies:1,pipeline:true,sky:[]},q);
    function show(){
        frame.begin(s,identity);
        frame.apply(s,item,pass,obj,!item.probe,(_,id,item,key)=>{pass[key]=id});
        return item.lamps.filter(Boolean);
    }
    const change=k=>s.call('QualitySettings','SetQualityLevel',null,[k,false]);
    const api=(name,...args)=>s.call(type,name,s.call('Rendering.Universal.UniversalRenderPipeline','get_asset',null,[]),args);
    assert.deepEqual([...show()].map(t=>t.brightness),[.5,2]);
    assert.equal(item.lamps[1].position.x,1);
    api('set_maxAdditionalLightsCount',-1);
    assert.equal(api('get_maxAdditionalLightsCount'),0);
    assert.equal(show().length,1);
    const v=api('get_cascade3Split');v.x=.3;
    near(api('get_cascade3Split').x,.1);
    api('set_cascade3Split',v);near(api('get_cascade3Split').x,.3);
    assert.throws(()=>api('set_shadowCascadeCount',5));
    assert.equal(api('get_shadowCascadeCount'),3);
    api('set_maxAdditionalLightsCount',12);
    assert.equal(api('get_maxAdditionalLightsCount'),8);
    assert.equal(show().length,9);
    s.harmonics={explicitSun:{$node:s.map[2]}};
    s.call('Light','set_cookie',s.map[2].components.Light,[s.visual.texture('shade')]);
    assert.equal(show()[0].brightness,.25);
    assert.equal(pass.cookie0Map,'shade');
    change(1);
    assert.equal(show().length,1);
    assert.equal(s.lightProfile().soft,false);
    near(pass.cookie0Info.x,0);
    obj.renderingLayerMask=2;
    assert.equal(show().length,0);
    change(2);
    assert.equal(show().length,0);
    s.map[1].projection.rendererIndex=1; // Forward+
    assert.equal(show().length,9);
    s.map[1].projection.rendererIndex=-1;
    assert.equal(show().length,0);
    change(3);obj.renderingLayerMask=1;
    assert.equal(show().length,9);
    assert.equal(pass.lamp0.w,1);
    for(let k=1;k<9;k++)assert.equal(pass['lamp'+k].w,.5);
    change(0);
    assert.equal(show().length,9);
    for(let k=0;k<9;k++)assert.equal(pass['lamp'+k].w,1);
});

test('Built-in light priorities keep diffuse-only contributions across quality changes',()=>{
    const s=polyScene({v:1,types:{},host:{quality:{index:0,levels:[
        {pixelLightCount:1,shadows:1},{pixelLightCount:4,shadows:2}]}},nodes:[
        {id:1,light:{type:'Directional',intensity:3}},{id:2,light:{type:'Directional',intensity:.5,renderMode:1}},
        {id:3,light:{type:'Directional',intensity:2,renderMode:2}},{id:4}]},[]);
    const item={},pass={},frame=polyForward(polyMath(),{limit:3,sky:[]},q);
    function show(){
        frame.begin(s,identity);
        frame.apply(s,item,pass,s.map[4],!item.probe);
        return Object.fromEntries([...item.lamps].map((l,i)=>[l.brightness,pass['lamp'+i].w]));
    }
    assert.equal(s.lightProfile().soft,false);
    assert.deepEqual(show(),{3:.5,.5:1,2:.5});
    s.call('QualitySettings','SetQualityLevel',null,[1,false]);
    assert.equal(s.lightProfile().soft,true);
    assert.deepEqual(show(),{3:1,.5:1,2:.5});
    s.call('Light','set_renderMode',s.map[3].components.Light,[0]);
    assert.deepEqual(show(),{3:1,.5:1,2:1});
});

test('Shadow selection follows the active profile, explicit sun and additional shadow policy',()=>{
    const type='Rendering.Universal.UniversalRenderPipelineAsset';
    const common={type,mainLightRenderingMode:1,additionalLightsRenderingMode:1,maxAdditionalLightsCount:4,
        shadowDistance:30,supportsMainLightShadows:true,supportsAdditionalLightShadows:true};
    const quality={index:0,levels:[0,1,2,3,4].map(pipeline=>({pipeline})),pipelines:[
        common,{...common,supportsMainLightShadows:false},{...common,additionalLightsRenderingMode:2},
        {...common,supportsAdditionalLightShadows:false},{...common,shadowDistance:0}]};
    const s=polyScene({v:1,camera:1,types:{},host:{quality},nodes:[
        {id:1,camera:true},{id:2,light:{type:'Directional',intensity:3,shadows:0}},
        {id:3,light:{type:'Directional',intensity:.8,shadows:1}},
        {id:4,light:{type:'Spot',intensity:2,shadows:1}},
        {id:5,light:{type:'Spot',intensity:1,shadows:2}}]},[]);
    const shadow=()=>s.shadowLight(s.lightProfile())?.id??0;
    const change=k=>s.call('QualitySettings','SetQualityLevel',null,[k,false]);
    assert.equal(shadow(),4);
    s.harmonics={explicitSun:s.map[3].components.Light};
    assert.equal(shadow(),3);
    change(1);
    assert.equal(shadow(),4);
    s.map[4].light.mask=0;
    assert.equal(shadow(),5);
    change(2);
    assert.equal(shadow(),3);
    s.harmonics.explicitSun=null;
    assert.equal(shadow(),0);
    change(3);
    assert.equal(shadow(),0);
    s.map[2].light.shadows=2;
    assert.equal(shadow(),2);
    change(4);
    assert.equal(shadow(),0);
});

test('Switching URP probe settings invalidates a stationary reflection selection without altering the public list',()=>{
    const type='Rendering.Universal.UniversalRenderPipelineAsset';
    const options={type,mainLightRenderingMode:1,reflectionProbeBoxProjection:true,reflectionProbeBlending:true};
    const single={...options,reflectionProbeBoxProjection:false,reflectionProbeBlending:false};
    const quality={index:0,levels:[0,1,2].map(pipeline=>({pipeline})),pipelines:[options,single,{...single,gpuResidentDrawerMode:1}]};
    const s=polyScene({v:1,camera:1,types:{},host:{quality},probes:{},nodes:[
        {id:1,camera:true},{id:2,reflection:{size:[3,3,3],boxProjection:true}},
        {id:3,reflection:{size:[3,3,3],boxProjection:true}},{id:4}]},[]);
    const n=s.map[4],M=polyMath(),box={size:M.v(2,2,2),min:M.v(-1,-1,-1),max:M.v(1,1,1)};
    s.rendererBounds=()=>box;
    const change=k=>{
        s.call('QualitySettings','SetQualityLevel',null,[k,false]);
        s.probes.prepare();
    };
    const probes=()=>{
        const a=s.probes.binding(n,0),b=s.probes.binding(n,1);
        return [a?.subject.id,a?.weight,a?.box,b?.weight??0];
    };
    change(0);
    assert.deepEqual(probes(),[2,.5,true,.5]);
    change(1);
    assert.deepEqual(probes(),[2,1,false,0]);
    const hits=[];
    s.probes.closest(n,box,hits);
    assert.deepEqual(hits.map(t=>t.weight),[.5,.5]);
    change(2);
    assert.deepEqual(probes(),[2,.5,false,.5]);
    change(0);
    assert.deepEqual(probes(),[2,.5,true,.5]);
});

test('Graphics settings keep asset identity, a new array per query and per-player overrides',()=>{
    const type='Rendering.Universal.UniversalRenderPipelineAsset';
    const quality={index:0,levels:[{pipeline:-1},{pipeline:1}],pipelines:[
        {type,name:'A',mainLightRenderingMode:1},{type,name:'B',mainLightRenderingMode:0}
    ],graphics:{cameraRelativeShadowCulling:false,defaultRenderingLayerMask:1,defaultGateFitMode:3,
        lightsUseLinearIntensity:false,lightsUseColorTemperature:false,objectName:'Project'},
        defaultPipeline:0,configuredPipelines:[1,0],activeColorSpace:1};
    const make=()=>polyScene({v:1,types:{},host:{quality},nodes:[{id:1,camera:true,projection:{gateFit:4}}]},[]);
    const api=(s,name,...a)=>s.call('Rendering.GraphicsSettings',name,null,a);
    const s=make(),call=(k,...a)=>api(s,k,...a);
    const first=call('get_allConfiguredRenderPipelines'),owner=call('GetGraphicsSettings');
    assert.equal(first.length,2);
    assert.equal(owner.name,'Project');
    assert.ok(owner===call('GetGraphicsSettings'));
    assert.equal(call('get_currentRenderPipelineAssetType'),type);
    assert.ok(first[1]===call('get_currentRenderPipeline'));
    assert.ok(first[0]===s.call('QualitySettings','GetRenderPipelineAssetAt',null,[1]));
    first[1]=null;
    assert.equal(call('get_allConfiguredRenderPipelines')[1].name,'A');
    call('set_cameraRelativeShadowCulling',1);
    assert.equal(call('get_cameraRelativeShadowCulling'),1);
    call('set_defaultRenderingLayerMask',-1);
    assert.equal(call('get_defaultRenderingLayerMask'),0xffffffff);
    call('set_defaultGateFitMode',1);
    const camera=s.map[1].components.Camera;
    assert.equal(s.call('Camera','get_gateFit',camera,[]),4);
    s.call('Camera','Reset',camera,[]);
    assert.equal(s.call('Camera','get_gateFit',camera,[]),1);
    s.host.pipelineLights();
    assert.equal(call('get_lightsUseLinearIntensity'),1);
    assert.equal(call('get_lightsUseColorTemperature'),1);
    call('set_defaultRenderPipeline',null);
    assert.equal(call('get_allConfiguredRenderPipelines').length,1);
    assert.equal(call('get_isScriptableRenderPipelineEnabled'),0);
    assert.equal(call('get_currentRenderPipelineAssetType'),null);
    s.call('QualitySettings','SetQualityLevel',null,[1,false]);
    assert.ok(call('get_currentRenderPipeline')===first[0]);
    assert.equal(call('get_isScriptableRenderPipelineEnabled'),1);
    const sibling=make();
    assert.equal(api(sibling,'get_defaultRenderingLayerMask'),1);
    assert.equal(api(sibling,'get_cameraRelativeShadowCulling'),0);
    assert.equal(api(sibling,'get_defaultGateFitMode'),3);
    assert.ok(owner!==api(sibling,'GetGraphicsSettings'));
    assert.equal(api(sibling,'get_lightsUseLinearIntensity'),0);
});

test('Global intensity and temperature invalidate a stationary light without changing its source color',()=>{
    const quality={index:0,levels:[{pipeline:-1,pixelLightCount:2}],graphics:{
        lightsUseLinearIntensity:false,lightsUseColorTemperature:false}};
    const s=polyScene({v:1,host:{quality},nodes:[{id:1,light:{type:'Directional',intensity:.5,
        useTemperature:true,temperature:4000}},{id:2}]},[]);
    const frame=polyForward(polyMath(),{limit:1,linear:true,linearIntensity:false,sky:[],
        temperatures:[[1000,1,.5,.25,1],[20000,1,.5,.25,1]]},q);
    const item={},pass={},source=s.map[1].light.color;
    function light(){
        frame.begin(s,identity);
        frame.apply(s,item,pass,s.map[2],!item.probe);
        return item.lamps[0].powerRGB;
    }
    const change=(name,v)=>s.call('Rendering.GraphicsSettings','set_'+name,null,[v]);
    const original=light();
    near(original[0],.21404114);
    change('lightsUseLinearIntensity',true);
    near(light()[0],.5);
    change('lightsUseColorTemperature',true);
    const adjusted=light();
    near(adjusted[0],.5);near(adjusted[1],.25);near(adjusted[2],.125);
    change('lightsUseColorTemperature',false);
    change('lightsUseLinearIntensity',false);
    assert.deepEqual(light(),original);
    assert.ok(source===s.map[1].light.color);
});
