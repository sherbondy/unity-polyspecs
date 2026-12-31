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

function renderValues(){
    const x=layers([layer(21)]);
    const s=x.state;
    const call=(kind,name,target,...args)=>s.call('Rendering.'+kind,name,target,args);
    const make=(key,...args)=>call(key,'.ctor',null,...args);
    const value=(o,name,...args)=>call(o.$type.slice(10),name,o,...args);
    return {x,s,call,make,value};
}

test('Renderer filters preserve unsigned masks, nullable ranges, copying and Unity 6.7 value equality',()=>{
    const {call,make,value,s}=renderValues();
    const zero=s.zero('Rendering.FilteringSettings');
    const all=call('FilteringSettings','get_defaultValue',null);
    assert.deepEqual([zero.layerMask,zero.batchLayerMask,zero.renderQueueRange.upperBound],[0,0,0]);
    assert.deepEqual([all.layerMask,all.batchLayerMask,all.renderingLayerMask,all.renderQueueRange.upperBound],
        [-1,0xffffffff,0xffffffff,5000]);
    assert.deepEqual([all.sortingLayerRange.lowerBound,all.sortingLayerRange.upperBound],[-32768,32767]);
    assert.equal(value(all,'Equals',make('FilteringSettings',null,-1,-1,0)),1);
    const q=make('RenderQueueRange',5000,0);
    const f=make('FilteringSettings',{value:q},-3,0x80000022,7);
    value(q,'set_lowerBound',4);
    assert.equal(value(f,'get_renderQueueRange').lowerBound,5000);
    const mask=value(f,'get_renderQueueRange');
    mask.upperBound=9;
    assert.equal(f.renderQueueRange.upperBound,0);
    assert.equal(value(f,'get_excludeMotionVectorObjects'),1);
    value(f,'set_excludeMotionVectorObjects',0);
    value(f,'set_batchLayerMask',-2147483648);
    assert.equal(value(f,'get_batchLayerMask'),0x80000000);
    assert.equal(value(f,'get_renderingLayerMask'),0x80000022);
    const other=make('FilteringSettings',null,-1,0xffffffff,0);
    const window=make('SortingLayerRange',-10,23);
    value(other,'set_sortingLayerRange',window);
    value(window,'set_upperBound',25);
    assert.equal(value(other,'get_sortingLayerRange').upperBound,23);
    assert.equal(value(other,'Equals',all),1);
    assert.equal(value(other,'GetHashCode'),value(all,'GetHashCode'));
    value(other,'set_forceAllMotionVectorObjects',1);
    assert.equal(value(other,'Equals',all),0);
    assert.notEqual(value(other,'GetHashCode'),value(all,'GetHashCode'));
});

test('Bad pass indices and queue bounds raise the managed range exception before mutation',()=>{
    const {s,make,value}=renderValues();
    const rangeError=e=>e.$type==='System.ArgumentOutOfRangeException';
    const set=make('RenderQueueRange',0,5000);
    for(const i of [-1,5001]){
        assert.throws(()=>make('RenderQueueRange',i,0),rangeError);
        assert.throws(()=>make('RenderQueueRange',5000,i),rangeError);
        assert.throws(()=>value(set,'set_lowerBound',i),rangeError);
        assert.throws(()=>value(set,'set_upperBound',i),rangeError);
    }
    assert.deepEqual([set.lowerBound,set.upperBound],[0,5000]);
    const tag=make('ShaderTagId','UniversalForward');
    const sort=s.zero('Rendering.SortingSettings');
    const a=make('DrawingSettings',tag,sort),b=make('DrawingSettings',tag,sort);
    assert.equal(value(a,'Equals',b),1);
    assert.deepEqual([a.mainLightIndex,a.enableInstancing,a.splitMask],[-1,1,3]);
    for(const i of [-1,16]){
        assert.throws(()=>value(a,'SetShaderPassName',i,tag),rangeError);
        assert.throws(()=>value(a,'GetShaderPassName',i),rangeError);
    }
    value(a,'SetShaderPassName',15,tag);
    tag.name='changed';
    assert.equal(value(a,'GetShaderPassName',15).name,'UniversalForward');
    assert.equal(value(a,'Equals',b),0);
    assert.equal(value(a,'GetHashCode'),value(b,'GetHashCode'));
    const snapshot=value(b,'get_sortingSettings');
    snapshot.customAxis.x=53;
    assert.equal(b.sortingSettings.customAxis.x,0);
    value(b,'set_sortingSettings',snapshot);
    snapshot.customAxis.x=0;
    assert.equal(b.sortingSettings.customAxis.x,53);
    assert.notEqual(value(a,'GetHashCode'),value(b,'GetHashCode'));
});


function cameraList(configure){
    const {x,s,call,make,value}=renderValues();
    const camera=s.find('Scope'),cam=s.component(camera,'Camera');
    const a=s.find('Scarlet'),b=s.find('Lemon');
    x.tick(1,.02);
    const parameters={},slot=s.ref(parameters,'p');
    assert.equal(s.call('Camera','TryGetCullingParameters',cam,[false,slot]),1);
    parameters.p.cullingMask=(1<<21)|(1<<22);
    const config=call('FilteringSettings','get_defaultValue',null);
    const draw=make('DrawingSettings',make('ShaderTagId','UniversalForward'),make('SortingSettings',cam));
    const visit=fn=>{
        s.features.open(camera,camera,true);
        try{
            const cullingResults=s.features.contextCall('Cull',[parameters.p]);
            const list=()=>s.features.rendererList({cullingResults,filteringSettings:config,drawSettings:draw});
            fn(list,()=>Array.from(list().items,m=>m.node.name));
        }finally{s.features.close(camera)}
    };
    configure({s,a,b,value,make,draw,config,visit});
}

test('Renderer lists apply signed layer intervals, queue and rendering layer masks before sorting',()=>{
    cameraList(({a,b,make,draw,config,visit})=>{
        a.sortLayer=-2;b.sortLayer=3;
        a.renderingLayerMask=1;b.renderingLayerMask=0x80000000;
        visit((list,names)=>{
            draw.sortingSettings.criteria=1;
            assert.deepEqual(names(),['Scarlet','Lemon']);
            const saved=list();
            config.sortingLayerRange=make('SortingLayerRange',-2,-2);
            assert.deepEqual(names(),['Scarlet']);
            config.sortingLayerRange=make('SortingLayerRange',3,4);
            config.renderingLayerMask=1;
            assert.deepEqual(names(),[]);
            config.renderingLayerMask=0x80000000;
            assert.deepEqual(names(),['Lemon']);
            config.renderQueueRange=make('RenderQueueRange',5000,0);
            assert.deepEqual(names(),[]);
            assert.deepEqual(Array.from(saved.items,i=>i.node.name),['Scarlet','Lemon']);
        });
    });
});

test('Renderer lists use the requested sort axis, perspective origin and per-renderer priority',()=>{
    cameraList(({s,a,b,draw,visit})=>{
        const pa=s.rendererBounds(a).center,pb=s.rendererBounds(b).center;
        const sort=draw.sortingSettings;
        visit((list,names)=>{
            sort.criteria=4;sort.distanceMetric=2;
            sort.customAxis={x:pa.x-pb.x,y:pa.y-pb.y,z:pa.z-pb.z};
            assert.deepEqual(names(),['Scarlet','Lemon']);
            const saved=list();
            sort.customAxis={x:pb.x-pa.x,y:pb.y-pa.y,z:pb.z-pa.z};
            assert.deepEqual(names(),['Lemon','Scarlet']);
            assert.equal(saved.items[0].node,a);
            sort.distanceMetric=0;sort.cameraPosition=pa;
            assert.deepEqual(names(),['Lemon','Scarlet']);
            sort.criteria=8;
            assert.deepEqual(names(),['Scarlet','Lemon']);
            sort.criteria=64;b.rendererPriority=-2;a.rendererPriority=5;
            assert.deepEqual(names(),['Lemon','Scarlet']);
        });
    });
});

test('Motion filters use frame history shared across camera culls and handle static fallback draws',()=>{
    cameraList(({s,a,b,draw,config,visit,make})=>{
        config.excludeMotionVectorObjects=1;
        visit((_,names)=>assert.equal(names().length,2));
        s.features.begin();
        a.p.x+=.1;
        visit((_,names)=>assert.deepEqual(names(),['Lemon']));
        visit((_,names)=>assert.deepEqual(names(),['Lemon']));
        a.motionVectorGenerationMode=0;
        visit((_,names)=>assert.equal(names().length,2));
        a.motionVectorGenerationMode=1;
        s.features.begin();
        visit((list,names)=>{
            assert.equal(names().length,2);
            const first=list().items[0].material;
            draw.tags=[make('ShaderTagId','UnmatchedPass')];
            assert.deepEqual(names(),[]);
            draw.fallbackMaterial=first;
            assert.equal(names().length,2);
            assert.ok(list().items.every(t=>t.material===first));
            draw.tags=[make('ShaderTagId','MotionVectors')];
            config.excludeMotionVectorObjects=0;
            assert.equal(names().length,0);
            b.p.z+=.1;
            assert.deepEqual(names(),['Lemon']);
        });
    });
});


test('ShaderTagId distinguishes the unassigned pass sentinel, default tag and a literal pass name',()=>{
    const {call,make,value,s}=renderValues();
    const named=make('ShaderTagId','UniversalForward');
    const draw=make('DrawingSettings',named,s.zero('Rendering.SortingSettings'));
    const zero=s.zero('Rendering.ShaderTagId'),blank=make('ShaderTagId','');
    const unused=value(draw,'GetShaderPassName',1);
    const cast=v=>call('ShaderTagId','op_Explicit',null,v);
    assert.equal(value(unused,'get_name'),'<unknown tag>');
    assert.equal(cast(unused),'<unknown tag>');
    assert.equal(cast(named),'UniversalForward');
    const caseAlias=cast('universalforward');
    assert.equal(value(caseAlias,'Equals',named),1);
    assert.equal(value(caseAlias,'GetHashCode'),value(named,'GetHashCode'));
    assert.equal(cast(zero),'');
    assert.equal(cast(value(s.zero('Rendering.DrawingSettings'),'GetShaderPassName',0)),'');
    assert.equal(value(unused,'Equals',zero),0);
    assert.equal(value(unused,'Equals',cast(cast(unused))),0);
    assert.equal(value(blank,'Equals',zero),1);
    assert.equal(value(blank,'GetHashCode'),322070806);
    assert.equal(value(unused,'GetHashCode'),322070805);
    assert.equal(value(named,'GetHashCode'),value(cast('UniversalForward'),'GetHashCode'));
    assert.equal(value(unused,'Equals',value(draw,'GetShaderPassName',15)),1);
});

test('Unused renderer list pass slots do not match every material',()=>{
    cameraList(({draw,make,value,visit})=>{
        const used=value(draw,'GetShaderPassName',0),gap=value(draw,'GetShaderPassName',1);
        value(draw,'SetShaderPassName',0,make('ShaderTagId','MissingPass'));
        value(draw,'SetShaderPassName',1,gap);
        value(draw,'SetShaderPassName',2,used);
        visit((list,names)=>{
            assert.deepEqual(names(),[]);
            value(draw,'SetShaderPassName',1,used);
            assert.equal(names().length,2);
        });
    });
});
