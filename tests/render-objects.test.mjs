import test from 'node:test';
import assert from 'node:assert/strict';
import {loadExample,play} from '../tools/runtime.mjs';

function layers(passes,compatibility=false,modify=()=>{}){
    const {doc}=loadExample('../Validation/Fixtures/survey');
    doc.init={};doc.symbols={};doc.types={};doc.assets=[];
    doc.renderCompatibility=compatibility;
    doc.graphPasses=!compatibility;
    doc.featureSets=[passes];
    modify(doc);
    return play('',new Map(),{},{doc,program:[]});
}
const paint={name:'Test',color:[0,0,1,1],lit:false,metallic:0,roughness:.5,materialId:2};
function layer(bit,depth=5,event=300){
    return {objectPass:'Occluded',tags:['UniversalForward','SRPDefaultUnlit'],layers:1<<bit,
        material:paint,event,transparent:false,state:{mask:4,depthState:{compareFunction:depth,writeEnabled:false}}};
}
for(const compat of [true,false]){
    const mode=compat?'compatibility':'graph';
    test(mode+' draws each selected object again without replacing the first pass',()=>{
        const x=layers([layer(22,3),layer(21,5,200),layer(21,1),layer(22,8)],compat);
        const s=x.state;
        x.tick(2,.02);
        const draws=s.commands.draws;
        assert.deepEqual(Array.from(draws,n=>n.layer),[21,22,22]);
        assert.deepEqual(Array.from(draws,n=>n.stateBlock.depthState.compareFunction),[5,3,8]);
        assert.ok(draws[0].drawOrder<0&&draws[1].drawOrder>0&&draws[1].drawOrder<draws[2].drawOrder);
        for(const n of draws){
            assert.equal(n.parts[0].color.b,1);
            assert.equal(n.onlyCamera,s.find('Scope'));
        }
        const camera=s.find('Scope');
        assert.equal(s.features.output(camera,camera.projection)?.featureList,undefined);
        const red=s.find('Scarlet');
        assert.equal(red.parts[0].color.r,1);
        assert.equal(red.parts[0].color.b,0);
        const part=s.component(red,'Renderer');
        s.call('Renderer','set_enabled',part,[false]);
        x.tick(1,.02);
        assert.deepEqual(Array.from(draws,n=>n.layer),[22,22]);
        s.call('Renderer','set_enabled',part,[true]);
        x.tick(1,.02);
        assert.deepEqual(Array.from(draws,n=>n.layer),[21,22,22]);
    });
    test(mode+' intersects queue, layer, shader tag and visibility filters and can keep the original material',()=>{
        const pass=layer(21);
        const x=layers([{...pass,tags:['ShadowCaster']},{...pass,transparent:true},{...pass,layers:0},
            {...pass,material:null,state:null}],compat);
        x.tick(2,.02);
        const {draws}=x.state.commands;
        assert.equal(draws.length,1);
        assert.equal(draws[0].parts[0].color.r,1);
        assert.equal(draws[0].stateBlock,null);
    });
    test(mode+' renders an offset perspective while preserving the next pass and original camera pose',()=>{
        const shifted={...layer(21),view:{offset:[.75,-.125,0,0],fov:60,restore:true}};
        const x=layers([shifted,layer(22)],compat),s=x.state;
        x.tick(2,.02);
        const draws=s.commands.draws;
        const {customView,customProjection}=draws[0].onlyCamera.projection;
        assert.equal(customView.m03,.75);
        assert.equal(customView.m13,-.125);
        assert.ok(Math.abs(customProjection.m11-Math.sqrt(3))<1e-5);
        assert.equal(draws[1].onlyCamera,s.find('Scope'));
        assert.equal(s.find('Scope').projection.customView,undefined);
    });
}

test('two manual renders retain separate completed pass lists and draw-time poses',()=>{
    const x=layers([layer(21)]),s=x.state,n=s.find('Scope'),camera=s.component(n,'Camera');
    const call=(key,...args)=>s.call('Camera',key,camera,args);
    s.call('Behaviour','set_enabled',camera,[false]);
    const red=s.find('Scarlet');
    call('Render');
    const first=s.commands.draws[0];
    const start=first.p.x;
    const rt=s.call('RenderTexture','.ctor',null,[64,64,24,0]);
    call('set_targetTexture',rt);
    s.move(red,{x:start+.25,y:0,z:0});
    call('Render');
    const second=s.commands.draws[1];
    const [a,b]=s.targets.passes();
    assert.equal(a.info.target,'rt0');
    assert.equal(b.info.target,rt.id);
    assert.ok(a.info.graphDraws.has(first)&&!a.info.graphDraws.has(second));
    assert.ok(b.info.graphDraws.has(second)&&!b.info.graphDraws.has(first));
    assert.equal(first.p.x,start);
    assert.equal(second.p.x,start+.25);
    assert.equal(a.info.captured.parts.find(p=>p.name===red.name).p.x,start);
    assert.equal(b.info.captured.parts.find(p=>p.name===red.name).p.x,start+.25);
    assert.equal(s.targets.passes().length,0);
});

test('an un-restored custom view carries to a later object pass in just this camera',()=>{
    const shifted={...layer(21),view:{offset:[.125,0,0,0],fov:60,restore:false}};
    const x=layers([shifted,layer(22)]),s=x.state;
    x.tick(2,.02);
    assert.equal(s.commands.draws[0].onlyCamera.projection.customView.m03,.125);
    assert.equal(s.commands.draws[1].onlyCamera.projection.customView.m03,.125);
    assert.equal(s.find('Scope').projection.customView,undefined);
});

function inversion(){
    const low=Array.from({length:20},(_,i)=>+(i%6===0));
    const high=low.map((v,i)=>i===18?1:i===4||i===9||i===14?1:-v);
    return {screenPass:'Inversion',material:paint,event:600,grade:high,range:{name:'_Intensity',initial:1,min:0,max:1,low,high}};
}
for(const mode of [false,true]){
    test('ordered camera color passes capture material values independently, compatibility '+mode,()=>{
        const x=layers([inversion(),layer(21),inversion()],mode),s=x.state,n=s.find('Scope');
        const measure=()=>{x.tick(1,.02);return s.features.output(n,n.projection)};
        const first=measure();
        assert.equal(first.grade[0],1);
        assert.equal(first.grade[4],0);
        assert.equal(first.graphDraws.size,1);
        const mat=s.visual.asset(paint);
        s.call('Material','SetFloat',mat,['_Intensity',.25]);
        const second=measure();
        assert.equal(second.grade[0],.25);
        assert.equal(second.grade[4],.375);
        assert.equal(first.grade[0],1);
        s.call('Material','SetFloat',mat,['_Intensity',1.1]);
        assert.throws(measure,/inside its exported range/);
    });
}

test('full-screen pass guards the shared material before the first camera and leaves clones editable',()=>{
    const x=layers([inversion()]),s=x.state;
    const m=s.visual.asset(paint);
    assert.equal(s.call('Material','GetFloat',m,['_Intensity']),1);
    assert.throws(()=>s.call('Material','SetFloat',m,['_Threshold',.3]),/Animate _Intensity/);
    assert.throws(()=>s.call('Material','SetColor',m,['_Color',null]),/Animate _Intensity/);
    assert.throws(()=>s.call('Material','EnableKeyword',m,['HIGH']),/Animate _Intensity/);
    s.call('Material','SetFloat',m,['_Intensity',.5]);
    const clone=s.visual.asset(m,true);
    s.call('Material','SetFloat',clone,['_Threshold',.5]);
    assert.equal(s.call('Material','GetFloat',clone,['_Threshold']),.5);
    const n=s.find('Scope');
    x.tick(1,.02);
    assert.equal(s.features.output(n,n.projection).grade[4],.5);
});
test('changing a fixed input fails even when another pass can animate it',()=>{
    const m=inversion(),fixed={...m,range:undefined};
    const s=layers([m,fixed]).state;
    const material=s.visual.asset(paint);
    assert.throws(()=>s.call('Material','SetFloat',material,['_Intensity',.3]),/inputs are fixed/);
    assert.equal(s.call('Material','GetFloat',material,['_Intensity']),1);
});
