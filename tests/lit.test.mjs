import test from 'node:test';
import assert from 'node:assert/strict';
import {decode,play,polyForward,polyMath,polyTangents} from '../tools/runtime.mjs';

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
