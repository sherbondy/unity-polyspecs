import {test} from 'node:test';
import assert from 'node:assert/strict';
import {polyMath,sceneFactory} from '../tools/runtime.mjs';

const M=polyMath();
const color=[0,0,0,1],ambient=Array(27).fill(0);
ambient[0]=.25;ambient[4]=.75;
const env={coefficients:ambient,ambientMode:4,reflectionIntensity:.75,
    ambientSkyColor:color,ambientGroundColor:color,ambientEquatorColor:color,subtractiveShadowColor:color,fog:{color}};
const values=[[0,0,0],[2,0,0],[0,2,0],[0,0,2]];
const positions=values.map(p=>M.v(...p));
const near=(a,b,e=1e-5)=>assert(Math.abs(a-b)<=e,a+' vs '+b);
function lighting(authored=false){
    let illumination=env;
    if(authored)illumination={...env,lightProbes:{cells:[3,1,0,2],samples:values.map((p,i)=>({
        p,sh:ambient.map((_,k)=>+(k===i)),mask:[1,i/4,0,.8]
    }))}};
    const s=sceneFactory({v:1,volumeLighting:true,illumination,dt:.02,lightmapAccess:true,
        nodes:[{id:1,name:'Joint',p:[0,0,0]},{id:2,name:'Actor',probeAnchor:1,parts:[{color}],bounds:{center:[.5,1,0],size:[2,2,2]}}]},[]);
    const probes=(key,t,...args)=>s.call('LightProbes',key,t,args);
    const api=(key,...args)=>probes(key,null,...args);
    const setting=(key,...args)=>s.call('LightmapSettings',key+'_lightProbes',null,args);
    function field(offset=0){
        const t=api('.ctor',4);
        const p=positions.map(v=>M.v(v.x+offset,v.y+offset,v.z+offset));
        const light=p.map((_,i)=>s.harmonics.empty(ambient.map((_,j)=>+(i===j))));
        assert.equal(probes('SetPositionsSelf',t,p,1),1);
        assert.equal(probes('SetSHCoefficientsSelf',t,light),1);
        p[2].y=712;light[0].shr0=145;
        return t;
    }
    function read(p){
        const out={};
        api('GetInterpolatedProbe',p,null,s.ref(out,'probe'));
        return out.probe;
    }
    return {s,api,probes,field,read,setting};
}

test('Generated and precomputed light probe cells agree inside, on an edge and beyond the hull',()=>{
    for(const authored of [false,true]){
        const {s,api,field,setting,read}=lighting(authored);
        if(!authored){
            const x=field();
            api('Append',x);
            assert(!setting('get'));
            api('Tetrahedralize');
        }
        for(let i=0;i<4;i++)near(read(positions[i])['shr'+i],1);
        const p=[M.v(.25,.25,.25),M.v(1,0,1),M.v(1.5,1.3,1),M.v(1.99,.4,0),M.v(.5,-.001,.5)];
        const results=[
            [.625,.125,.125,.125],[0,.5,0,.5],
            [0,.36318,.33760,.29922],[0,.69933,.21168,.08899],[.25,0,0,0]];
        const a=Array(5),m=Array(5);
        api('CalculateInterpolatedLightAndOcclusionProbes',p,a,m);
        for(let i=0;i<p.length;i++){
            const single=read(p[i]);
            for(let k=0;k<4;k++){
                near(a[i]['shr'+k],results[i][k]);
                near(single['shr'+k],results[i][k]);
            }
        }
        near(m[0].y,authored?.1875:1);near(m[4].w,1);
        near(a[4].shr4,.75);
        const small=[],mask=Array(9);
        s.call('LightProbes','CalculateInterpolatedLightAndOcclusionProbes',null,
            [p,small,mask],null,'System.Collections.Generic.List');
        assert.equal(mask.length,5);assert.equal(small.length,5);
        assert.throws(()=>api('CalculateInterpolatedLightAndOcclusionProbes',p,[],null));
        assert.throws(()=>api('CalculateInterpolatedLightAndOcclusionProbes',p,null,null));
    }
});

test('Registration, rebuilds, SH updates and per-field data retain distinct lifetimes',()=>{
    const {s,api,probes,field,setting,read}=lighting();
    const counts={},handlers={};
    for(const k of ['lightProbesUpdated','needsRetetrahedralization','tetrahedralizationCompleted']){
        counts[k]=0;
        handlers[k]={$nativeDelegate:()=>counts[k]++};
        api('add_'+k,handlers[k]);
    }
    const a=field();
    assert.equal(counts.lightProbesUpdated,2);assert.equal(counts.needsRetetrahedralization,2);
    assert.equal(probes('get_cellCountSelf',a),0);
    assert.equal(api('IsActive',a),0);
    setting('set',a);api('Tetrahedralize');
    assert.equal(probes('get_cellCount',a),5);
    assert.equal(api('GetReferenceCount',a),1);
    const b=field(5);
    api('Append',b);api('Append',b);
    assert.equal(api('GetReferenceCount',b),2);api('Remove',b);
    assert.equal(probes('get_count',a),4);
    api('TetrahedralizeAsync');
    assert.equal(counts.tetrahedralizationCompleted,1);
    s.tick(.02);
    assert.equal(counts.tetrahedralizationCompleted,2);
    assert.equal(probes('get_count',a),8);assert.equal(probes('get_countSelf',a),4);
    assert.equal(probes('get_count',b),4);
    assert.equal(probes('get_cellCount',a),19);
    assert.equal(probes('get_cellCount',b),0);
    near(read(M.v(5,7,5)).shr2,1);
    api('Remove',b);
    assert.equal(api('GetReferenceCount',b),0);
    assert.equal(probes('get_count',a),8);
    api('Tetrahedralize');
    near(read(M.v(5,7,5)).shr0,.25);
    const list=probes('get_bakedProbes',a);
    list[2].shr2=8;
    near(read(positions[2]).shr2,1);
    probes('set_bakedProbes',a,list);
    near(read(positions[2]).shr2,8);
    list[2].shr2=82;
    near(probes('GetSHCoefficientsSelf',a)[2].shr2,8);
    const loc=probes('GetPositionsSelf',a);
    loc[2].x=42;near(probes('get_positions',a)[2].x,0);
    assert.equal(probes('SetPositionsSelf',a,[positions[0]],1),0);
    for(const k in handlers)api('remove_'+k,handlers[k]);
    api('Tetrahedralize');
    assert.equal(counts.tetrahedralizationCompleted,3);
    setting('set',null);assert.equal(api('IsActive',a),0);
});
