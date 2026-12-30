import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const api='UIElements.';
function view(raw={},assets=[]){
    const root={rect:[0,0,100,60],graphic:{mesh:'unit',texture:'art'},imageSize:[32,16],...raw};
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],aspect:1.5,ortho:1,
        ui:true,panelFilters:true,styleSheets:!!assets.length,assets,clip:true,toolkit:{graphic:{mesh:'unit'},styleVersion:67},
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{width:360,height:240,root:{rect:[0,0,360,240],children:[root]}}}}]},[],{});
    const e=s.map[1].document.root.children[0];
    const set=(k,v)=>s.call(api+'IStyle','set_'+k,e.style,[v]);
    const inline=k=>s.call(api+'IStyle','get_'+k,e.style,[]);
    const get=k=>s.call(api+'IResolvedStyle','get_'+k,e.resolved,[]);
    const tick=()=>{s.tick(1/60);return e.node.parts[0].picture};
    return {s,e,get,inline,set,tick};
}

const equal=(a,b)=>assert.deepEqual(structuredClone(a),structuredClone(b));
const wrap=value=>({$style:true,keyword:0,value});
const clear={keyword:1,value:null};
const shade=[10,[[0,4,1],[0,-3,1],[0,2,1],[1,[.25,1,0,.5],0]],null];
const blur=[7,[[0,2,1]],null];

test('a panel slot is a checked writable reference in the calling struct',()=>{
    const {s}=view(),owner={$struct:true,__0:2,__1:4};
    const slot=s.toolkit.slot;
    const a=slot(owner,1,2,'System.Int32');
    s.write(a,8);
    equal(owner,{$struct:true,__0:2,__1:8});
    const snapshot=s.val(owner);
    s.write(a,12);
    assert.equal(snapshot.__1,8);
    for(const i of [-1,2,4294967295])assert.throws(()=>slot(owner,i,2,'System.Int32'),
        e=>e.$type==='System.IndexOutOfRangeException');
    assert.equal(owner.__2,undefined);
});

test('filter settings preserve units, order and independent value copies',()=>{
    const {s,get,set,inline}=view();
    const {pack,unpack}=s.toolkit.filters;
    assert.equal(inline('filter').keyword,1);
    assert.equal(inline('filter').value,null);
    const input=[shade,blur].map(unpack);
    set('filter',wrap(input));
    input[0].m_Parameters.__3.m_ColorValue.a=1;
    input.reverse();
    const a=get('filter');
    equal(a.map(pack),[shade,blur]);
    a[1].m_Parameters.__0.m_FloatValue=-8;
    const b=inline('filter');
    equal(b.value.map(pack),[shade,blur]);
    b.value.length=0;
    equal(inline('filter').value.map(pack),[shade,blur]);
});

test('clearing a filter recovers the cascade without touching the backdrop',()=>{
    const {s,set,inline,get}=view({filter:[shade],backdropFilter:[blur]});
    const {pack,unpack}=s.toolkit.filters;
    assert.equal(inline('backdropFilter').keyword,1);
    set('filter',wrap([unpack(blur)]));
    equal(get('filter').map(pack),[blur]);
    set('filter',{keyword:3});
    assert.equal(inline('filter').keyword,3);
    equal(get('filter'),[]);
    equal(get('backdropFilter').map(pack),[blur]);
    set('filter',clear);
    equal(get('filter').map(pack),[shade]);
    set('backdropFilter',wrap([]));
    equal(inline('backdropFilter').value,[]);
    equal(get('backdropFilter'),[]);
});

test('USS resolves nested filter arguments, scope changes and inline precedence',()=>{
    const sheet={type:api+'StyleSheet',name:'effects',fields:{
        rules:[{parts:[[0,'.tinted']],index:0,specificity:10}],
        declarations:[{$vars:{'--offset':[[3,4,1]],'--ink':[[4,[.25,1,0,.5]]]},$plan:[
            ['filter',[[10,14,[[8,'--offset'],[3,-3,1],[3,2,1],[8,'--ink']]]]],
            ['backdropFilter',[[10,11,[[3,2,1]]]]]
        ]}]
    }};
    const {s,e,get,inline,set}=view({classes:['tinted'],sheets:[{$asset:0}],filterInline:[blur],inline:['filter']},[sheet]);
    const {pack}=s.toolkit.filters;
    s.tick(1/30);
    equal(get('filter').map(pack),[blur]);
    equal(get('backdropFilter').map(pack),[blur]);
    assert.equal(inline('backdropFilter').keyword,1);
    set('filter',clear);
    equal(get('filter').map(pack),[shade]);
    s.call(api+'VisualElement','RemoveFromClassList',e,['tinted']);
    s.tick(1/30);
    equal(get('filter'),[]);
    equal(get('backdropFilter'),[]);
});

test('filter parsing preserves stacked arguments without losing units or commas',()=>{
    const {s}=view(),{parse}=s.toolkit.filters;
    equal(parse('filter',[[10,13,[[3,.25,8]]],[10,7,[[3,70,2]]],
        [10,6,[[7,'red',[1,0,0,1]]]],[10,14,[[2,0],[11],[2,5],[2,0],[4,[0,0,0,1]]]]]),
        {filter:[[9,[[0,Math.fround(Math.PI/2),8]],null],[3,[[0,Math.fround(.7),2]],null],[2,[[1,[1,0,0,1],0]],null],
            [10,[[0,0,0],[0,5,0],[0,0,0],[1,[0,0,0,1],0]],null]]});
    assert.equal(parse('filter',[[10,14,Array(5).fill([2,0])]]),undefined);
    assert.equal(parse('filter',[[10,5,[[2,4]]]]),undefined);
    equal(parse('backdropFilter',[[1,'none']]),{backdropFilter:[]});
});

const channel=(type,v,unit=0)=>[type,[[0,v,unit]],null];
const invert=channel(4,1),contrast=channel(8,2);
test('filter scopes composite in postorder and exclude later siblings from the backdrop',()=>{
    const {s,e,set}=view({filter:[blur],children:[
        {rect:[2,4,50,48]},
        {rect:[10,4,12,12],filter:[contrast],backdropFilter:[invert]},
        {rect:[52,4,14,12]}]});
    const {plan}=s.toolkit.filters;
    s.tick(1/30);
    const [a,b,c]=e.children,p=plan();
    assert.ok(p);
    const [background,inside,outside]=p.jobs;
    assert.equal(p.jobs.length,3);
    assert.ok(background.behind);
    assert.equal(background.e,b);
    assert.equal(background.to,outside);
    assert.ok(background.order<inside.order);
    assert.equal(inside.to,outside);
    assert.equal(outside.e,e);
    assert.equal(p.group(a.node),outside);
    assert.equal(p.group(b.node),inside);
    assert.equal(p.group(c.node),outside);
    assert.ok(a.node.order<outside.backdrops[0].order);
    assert.ok(c.node.order>outside.backdrops[0].order);
    assert.ok(b.node.order>outside.backdrops[0].order);
    set('display',{$style:true,value:1});
    s.tick(1/30);
    assert.equal(plan(),null);
    set('display',{$style:true,value:0});
    s.tick(1/30);
    assert.equal(plan().jobs.length,3);
    s.call(api+'VisualElement','RemoveFromHierarchy',e,[]);
    s.tick(1/30);
    assert.equal(plan(),null);
});
test('opacity applies once to a premultiplied group and offsets never introduce opaque pixels',()=>{
    const {s}=view(),{operations}=s.toolkit.filters;
    const pass=operations([invert,channel(3,.5,2)]);
    assert.equal(pass.length,1);
    const mul=rgba=>pass[0].matrix.map(r=>r.reduce((v,k,i)=>v+k*rgba[i],0));
    equal(mul([0,0,0,0]),[0,0,0,0]);
    equal(mul([.25,.125,0,.5]),[.125,.1875,.25,.25]);
    const stacked=operations([shade,channel(4,.25),blur]);
    assert.equal(stacked.length,5);
    assert.equal(stacked[0].radius,2);
    equal(stacked[1].offset,[4,-3]);
    equal(stacked[1].ink,[.25,1,0,.5]);
    assert.equal(operations([channel(7,0)]).length,0);
    assert.equal(operations([contrast,invert]).length,2);
    const turn=operations([channel(9,Math.PI,8)])[0].matrix;
    equal(turn,operations([channel(9,Math.PI,5)])[0].matrix);
});
test('the backdrop capture follows the panel coordinate transform',()=>{
    const {s,e}=view({backdropFilter:[blur],rect:[30,20,90,60]});
    s.tick(1/30);
    const {crop,plan}=s.toolkit.filters;
    const [x,y]=crop(plan().jobs[0]);
    const uv=(a,b)=>[x,y].map(r=>r[0]*a/360+r[1]*(1-b/240)+r[2]);
    const close=(a,b)=>a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<1e-4,v+' vs '+b[i]));
    const {x:left,y:top,width,height}=e.bounds;
    close(uv(left,top),[0,1]);
    close(uv(left+width,top+height),[1,0]);
    close(uv(left+width/2,top+height/2),[.5,.5]);
});

import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {pkg,polyMath} from '../tools/runtime.mjs';

// Inspect the real render commands, including transient texture lifetimes.
// Only the two-player readback trial compares the final rendered pixels.
function trace(){
    const cameras=[],outputs=[];
    let next=1;
    class Vector{constructor(x,y,z,w){Object.assign(this,{x,y,z,w})}}
    class Layer{
        constructor(bits){this.bits=bits}
        union(other){return new Layer(this.bits|other.bits)}
    }
    const api={vec4:Vector,vec3:Vector,vec2:Vector,script:Object.fromEntries(['panelEffect','panelFilter0','panelFilter1'].map(id=>[id,{clone:()=>({mainPass:{}})}])),
        LayerSet:{makeUnique:()=>new Layer(1<<(next++))},Camera:{Type:{},DeviceProperty:{}},
        ClearColorOption:{CustomColor:1},BlendMode:{Disabled:0,PremultipliedAlphaHardware:1}};
    const source=readFileSync(pkg+'/Runtime~/panelEffects.js','utf8');
    const attach=runInNewContext(source+';polyPanelEffects',api);
    function transform(){return {setLocalPosition(p){this.p=p},setLocalRotation(q){this.q=q},setLocalScale(s){this.s=s}}}
    const white={};
    const fx=attach(polyMath(),null,{}, {renderOrder:0},()=>{
        const c={colorRenderTargets:[{}]};
        cameras.push(c);
        return {createComponent:()=>c,getTransform:transform};
    },v=>v,q=>q,(x,y)=>({control:{resolution:new Vector(x,y)}}),()=>{
        const quad={obj:{setParent(){}},pass:{},visual:{setRenderOrder(i){this.order=i}},t:transform()};
        outputs.push(quad);
        return quad;
    },white);
    return {cameras,outputs,white,update:s=>fx.update(s,()=>new Layer(1)),route:n=>fx.route(n,new Layer(1)).bits};
}
test('isolated UI effects pool GPU attachments and release unused textures on reset',()=>{
    const {s,e,set}=view({filter:[shade,invert]});
    const {update,cameras,outputs,route,white}=trace();
    s.tick(1/30);
    assert.ok(update(s));
    assert.equal(cameras.length,3);
    const [capture,blur,shadow]=cameras;
    const [horizontal,vertical,result]=outputs;
    assert.ok(capture.renderOrder<blur.renderOrder&&blur.renderOrder<shadow.renderOrder&&shadow.renderOrder<0);
    assert.equal(route(e.node),capture.renderLayer.bits);
    assert.equal(horizontal.obj.layer,blur.renderLayer);
    assert.equal(horizontal.pass.baseTex,capture.renderTarget);
    assert.equal(vertical.pass.baseTex,blur.renderTarget);
    assert.equal(vertical.pass.fxSource,capture.renderTarget);
    assert.equal(vertical.pass.fxShift.w,1);
    assert.ok(vertical.pass.fxShift.x<0&&vertical.pass.fxShift.y<0);
    assert.equal(vertical.obj.layer,shadow.renderLayer);
    assert.equal(result.pass.baseTex,shadow.renderTarget);
    assert.equal(result.obj.layer.bits,1);
    assert.equal(result.pass.blendMode,1);
    assert.equal(horizontal.pass.blendMode,0);
    const p=horizontal.pass;
    const taps=[p.fxTap0,p.fxTap1,p.fxTap2,p.fxTap3];
    assert.ok(p.fxAxis.x>0&&p.fxAxis.y===0);
    assert.ok(vertical.pass.fxAxis.x===0&&vertical.pass.fxAxis.y>0);
    const weight=taps.reduce((sum,tap)=>sum+2*(tap.y+tap.w),p.fxShift.z);
    assert.ok(Math.abs(weight-1)<1e-6);
    update(s);
    assert.equal(cameras.length,3);
    set('filter',{keyword:3});
    s.tick(1/30);
    assert.equal(update(s),false);
    assert.equal(route(e.node),1);
    assert.ok(cameras.every(c=>!c.enabled&&c.renderTarget.control.resolution.x===1));
    assert.ok(outputs.every(q=>!q.obj.enabled&&q.pass.baseTex===white&&q.pass.fxSource===white));
    set('filter',clear);
    s.tick(1/30);
    update(s);
    assert.equal(cameras.length,3);
    assert.ok(cameras.every(c=>c.enabled&&c.renderTarget.control.resolution.x===360));
});
test('backdrop sees only earlier panel siblings and composites before the source control',()=>{
    const {s,e}=view({filter:[invert],children:[
        {rect:[2,4,50,48]},
        {rect:[10,4,12,12],filter:[contrast],backdropFilter:[invert]},
        {rect:[52,4,14,12]}]});
    s.tick(1/30);
    const {update,route,outputs,cameras}=trace();
    update(s);
    const [a,b,c]=e.children,[glass,child,frame]=cameras;
    assert.equal(route(a.node),glass.renderLayer.bits|frame.renderLayer.bits);
    assert.equal(route(b.node),child.renderLayer.bits);
    assert.equal(route(c.node),frame.renderLayer.bits);
    assert.equal(outputs[0].obj.layer,frame.renderLayer);
    assert.notEqual(outputs[0].obj.layer,child.renderLayer);
    assert.equal(outputs[0].visual.order,b.node.order+999999);
    assert.ok(outputs[0].pass.fxClipX.x>1);
    assert.equal(outputs[1].obj.layer,frame.renderLayer);
    assert.equal(outputs[2].obj.layer.bits,1);
});

test('style-sheet units normalize exactly once and use the declared default on type mismatch',()=>{
    const {s}=view(),{parse,definition,operations}=s.toolkit.filters;
    s.doc.panelFilterDefs={9:['hue-rotate',[['angle',[0,0,5],[0,.5,5]]]]};
    const args=items=>parse('filter',[[10,13,items]]).filter;
    equal(args([]),[[9,[[0,.5,5]],null]]);
    equal(args([[4,[1,1,0,1]]]),args([]));
    equal(args([[2,.5],[3,20,1]]),[channel(9,.5)]);
    const angle=Math.fround(Math.PI/2);
    for(const [unit,n] of [[5,90],[6,100],[7,angle],[8,.25]]){
        const stack=args([[3,n,unit]]);
        equal(stack,[channel(9,angle,unit)]);
        equal(operations(stack),operations([channel(9,angle)]));
    }
    equal(args([[3,500,4]]),[channel(9,.5,4)]);
    assert.equal(definition(9),definition(9));
    assert.equal(definition(9).m_Parameters[0].m_InterpolationDefaultValue.m_FloatValue,0);
    assert.equal(definition(9).m_Parameters[0].defaultValue.m_FloatValue,.5);
    assert.equal(definition(0),null);
});

function customLayer(s){
    const material={name:'Ink',id:7,values:{'@_Amount':.25,'@_Axis':{x:2,y:3},'@_Tint':{r:.8,g:.75,b:.5,a:.4}}};
    const bindings=[{m_Name:'_Tint',m_Index:0},{m_Name:'_Amount',m_Index:1}];
    const fields=[['_Amount',1,[1,0,0,0]],['_Axis',2,[0,0,0,0]],['_Tint',4,[1,1,1,1]]];
    const definition={$asset:true,name:'Effects',m_Passes:[
        {m_Material:material,m_PassIndex:1,m_ParameterBindings:bindings},
        {m_Material:material,m_PassIndex:0,m_ParameterBindings:[]}]};
    s.doc.panelKernels={7:{1:[0,fields],0:[1,fields]}};
    const row=[1,[[1,[0,.2,.9,1],0],[0,.8,0]],definition];
    return {row,definition,material};
}

test('custom passes keep binding order, pass index and shared material defaults independent',()=>{
    const {s}=view(),{operations,pack,unpack}=s.toolkit.filters;
    const {row,material}=customLayer(s);
    equal(operations([pack(unpack(row))]),[
        {custom:0,values:[[.8,0,0,0],[2,3,0,0],[0,.2,.9,1]]},
        {custom:1,values:[[.25,0,0,0],[2,3,0,0],[.8,.75,.5,.4]]}
    ]);
    const result=operations([invert,row,contrast,row]);
    equal(result.map(v=>v.custom??'matrix'),['matrix',0,1,'matrix',0,1]);
    material.values['@_Amount']=.1;
    delete material.values['@_Tint'];
    const current=operations([row]);
    equal(current[0].values[0],[.8,0,0,0]);
    equal(current[1].values,[[.1,0,0,0],[2,3,0,0],[1,1,1,1]]);
    assert.equal(result[2].values[0][0],.25);
    assert.equal(material.values['@_Amount'],.1);
});

test('filter inputs bind on the isolated panel pixel rectangle and release after a program swap',()=>{
    const {s,e,set}=view({rect:[30,20,90,60]}),{unpack}=s.toolkit.filters;
    const {row}=customLayer(s),{cameras,outputs,white,update}=trace();
    const draw=rows=>{set('filter',wrap(rows.map(unpack)));s.tick(1/30);update(s)};
    draw([row]);
    const [a,b]=outputs;
    assert.equal(a.program,'panelFilter0');
    assert.equal(b.program,'panelFilter1');
    assert.equal(a.pass.baseTex,cameras[0].renderTarget);
    assert.equal(b.pass.baseTex,cameras[1].renderTarget);
    assert.equal(a.pass.fxBind0.x,.8);
    assert.equal(b.pass.fxBind0.x,.25);
    assert.equal(a.pass.fxBind2.z,.9);
    const {x,y,width,height}=e.bounds,box=a.pass.fxRegion;
    equal([box.x,box.y,box.z,box.w],[x/360,(240-y-height)/240,width/360,height/240]);
    assert.equal(a.pass.fxTexel.z,360);
    assert.equal(a.pass.fxTexel.y,1/240);
    const old=a.pass;
    draw([invert]);
    assert.equal(a.program,'panelEffect');
    assert.equal(old.baseTex,white);
    assert.equal(a.pass.fxShift.z,1);
    assert.equal(b.pass.baseTex,white);
    assert.equal(b.obj.enabled,false);
    draw([row]);
    assert.equal(outputs.length,2);
    assert.equal(cameras.length,2);
    assert.equal(a.pass.fxBind0.x,.8);
    assert.equal(b.obj.enabled,true);
    draw([]);
    assert.ok(outputs.every(q=>!q.obj.enabled&&q.pass.baseTex===white));
});

test('an uncompiled pass, missing binding or non-finite custom argument is never drawn as white',()=>{
    const {s}=view(),{operations}=s.toolkit.filters;
    const {row,definition}=customLayer(s);
    const pass=definition.m_Passes[0];
    pass.m_PassIndex=3;
    assert.throws(()=>operations([row]),/No exported UI filter pass/);
    pass.m_PassIndex=1;
    pass.m_ParameterBindings[0].m_Name='_Unknown';
    assert.throws(()=>operations([row]),/Missing UI filter uniform/);
    pass.m_ParameterBindings[0].m_Name='_Tint';
    row[1][1][1]=NaN;
    assert.throws(()=>operations([row]),/Non-finite UI filter input/);
});

test('the default UI filter writer uses parameter order and retains material values on kind mismatch',()=>{
    const {s}=view(),{operations}=s.toolkit.filters;
    const {row,definition}=customLayer(s);
    const bindings=definition.m_Passes[0].m_ParameterBindings;
    bindings[0].m_Index=1;
    bindings[1].m_Index=0;
    equal(operations([row])[0].values,[[.8,0,0,0],[2,3,0,0],[0,.2,.9,1]]);
    bindings.reverse();
    equal(operations([row])[0].values,[[.25,0,0,0],[2,3,0,0],[.8,.75,.5,.4]]);
    bindings.reverse();
    row[1].pop();
    equal(operations([row])[0].values,[[.25,0,0,0],[2,3,0,0],[0,.2,.9,1]]);
});
