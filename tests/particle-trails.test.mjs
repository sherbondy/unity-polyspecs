import {polyScene,polyMath} from '../tools/runtime.mjs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
const {v,q,v2,euler,color,ar,unit,len,sub}=polyMath();
const zero=v(.1,.05,.3),east=v(2);
function trial({world=false,mode=0,jobs=false,live=false,seed=731,renderer='Billboard',surface=true}={}){
    const s=polyScene({v:1,camera:2,curves:true,particleApi:true,particles:true,particleTrails:true,pixels:true,mutableMeshes:[],types:{},
        particleJobs:jobs,buffers:true,turbulence:true,nodes:[
            {id:1,name:'Afterglow',kind:'ParticleSystemRenderer',
              parts:[{color:[1,1,1,1],transparent:true},...surface?[{color:[1,1,1,1],transparent:true,texture:5}]:[]],
              particles:{duration:2,loop:false,auto:false,prewarm:false,delay:0,life:1,speed:0,size:.2,spin:0,flip:0,
                tint:[1,1,1,1],gravity:0,speedScale:1,world,scale:'Hierarchy',unscaled:false,capacity:64,stop:'None',
                seed,emitting:false,rate:0,distance:0,bursts:[],frames:[{texture:null,uv:[0,0,1,1]}],
                align:'View',mode:renderer,pivot:[0,0,0],...live?{live:[]}:{}}
            },{id:2,name:'View',kind:'Camera',p:[0,0,-6],camera:{ortho:true},tag:'MainCamera'}]},[]);
    const n=s.map[1],f=n.fx,ps=f.c,ren=n.components.ParticleSystemRenderer;
    const cam={$type:'Camera',$node:s.map[2]};
    const call=(key,...args)=>s.call('ParticleSystem',key,ps,args);
    const render=(key,...args)=>s.call('ParticleSystemRenderer',key,ren,args);
    const t=call('get_trails');
    const module=(key,...args)=>s.call(t.$type,key,t,args);
    const set=(k,a)=>module('set_'+k,a),read=k=>module('get_'+k);
    set('enabled',true);set('mode',mode);set('minVertexDistance',.04);
    if(!live){call('Play',false);call('Pause',false)}
    function emit(pos=zero,velocity=east,size=.2,life=1,seed=9,paint=[90,160,240,220]){
        call('Emit',{$type:'ParticleSystem+EmitParams',position:pos,velocity,startLifetime:life,randomSeed:seed,
            startSize3D:v(size,size,size),startColor:color(...paint)},1);
    }
    function advance(n=1,dt=.05){for(let i=0;i<n;i++)call('Simulate',dt,false,false,false)}
    const mesh=s.meshes.create('Measured');
    function bake(opt=0,main=false){
        render(main?'BakeMesh':'BakeTrailsMesh',mesh,cam,opt);
        return {v:mesh.vertices.map(ar),i:Array.from(mesh.parts[0].indices),uv:mesh.uv.map(ar),colors:mesh.colors.map(c=>ar(c).map(x=>Math.round(x*255))),
            n:mesh.normals.map(ar),tangents:mesh.tangents.map(ar),vertexCount:mesh.vertexCount};
    }
    const surfaceMesh=()=>s.particles.geometry(n).get('particle-trail-0');
    return {s,n,mesh,cam,call,t,module,read,set,emit,advance,bake,render,f,surfaceMesh};
}

test('All trail fields, curve multipliers, renderer streams and detachable materials persist across changes',()=>{
    const {read,set,s,n,render}=trial();
    const check={minVertexDistance:.02,worldSpace:true,dieWithParticles:false,ratio:.52,sizeAffectsWidth:false,
        sizeAffectsLifetime:true,generateLightingData:true,textureMode:3,mode:1,inheritParticleColor:false,
        ribbonCount:4,shadowBias:.12,splitSubEmitterRibbons:true,attachRibbonsToTransform:true};
    for(const [k,a] of Object.entries(check)){set(k,a);assert.equal(read(k),+a)}
    const vector=v2(3,-2);set('textureScale',vector);vector.y=1;
    assert.deepEqual(Array.from(ar(read('textureScale'))),[3,-2]);
    for(const k of ['widthOverTrail','lifetime']){
        const curve=s.call('ParticleSystem+MinMaxCurve','op_Implicit',null,[.18]);
        set(k,curve);set(k+'Multiplier',.5);
        assert.equal(read(k+'Multiplier'),.5);
        assert.equal(read(k).constantMax,.5);
    }
    for(const k of ['colorOverLifetime','colorOverTrail']){
        const ink=s.call('ParticleSystem+MinMaxGradient','op_Implicit',null,[color(.2,.3,.4,.5)]);
        set(k,ink);assert.deepEqual(Array.from(ar(read(k).colorMax)),[.2,.3,.4,.5]);
    }
    const out=[-1],incoming=[0,1,2,3,4,49,50];
    render('SetActiveTrailVertexStreams',incoming);incoming.pop();
    render('GetActiveTrailVertexStreams',out);
    assert.equal(render('get_activeTrailVertexStreamsCount'),7);
    assert.equal(out[6],50);
    const m=render('get_trailMaterial');
    assert(m);
    render('set_trailMaterial',null);assert.equal(render('get_trailMaterial'),null);
    render('set_trailMaterial',m);assert.equal(render('get_trailMaterial'),m);
    assert.notEqual(m,n.parts[0].material);
    set('enabled',false);set('enabled',true);assert.equal(read('ratio'),.52);
});

test('Saved trails are independent of future simulation and can be supplied together with particle state',()=>{
    const x=trial();x.emit();x.advance(5);
    const arr=new Array(8);
    const before=x.bake(),count=x.call('GetParticles',arr);
    const captured=x.call('GetTrails'),box={state:x.s.zero('ParticleSystem+Trails')};
    x.s.call('ParticleSystem+Trails','set_capacity',box.state,[128]);
    const ref=x.s.ref(box,'state');
    assert(x.call('GetTrails',ref)>0);assert(box.state.capacity>=128);
    x.advance(3);assert.notDeepEqual(x.bake(),before);
    x.call('SetParticlesAndTrails',arr,captured,count);
    assert.deepEqual(x.bake(),before);
    x.advance(4);x.call('Clear',false);
    assert.equal(x.bake().vertexCount,0);
    assert.equal(x.call('get_particleCount'),0);
    assert.equal(x.call('get_isStopped'),1);
    // The paired restore repopulates a cleared, stopped buffer without
    // restarting it. Compare the actual vertices as well as its state.
    x.call('SetParticlesAndTrails',arr,box.state,count,0);
    assert.equal(x.call('get_particleCount'),count);
    assert.equal(x.call('get_isStopped'),1);
    assert.equal(x.call('IsAlive',false),1);
    assert.deepEqual(x.bake(),before);
    x.call('Play',false);x.call('Pause',false);
    x.call('SetParticlesAndTrails',arr,box.state,count,0);
    assert.deepEqual(x.bake(),before);
});

test('Live particle swaps preserve separate paths and do not connect unrelated seeds',()=>{
    const x=trial({live:true}),push=(...rows)=>x.s.particles.live(x.n,rows);
    const row=(k,y,X,age)=>[X,y,0,.1,.1,0,255,210,30,255,age,2,k];
    push(row(15,0,0,.1),row(3,1,0,.1));push(row(3,1,.2,.2),row(15,0,.2,.2));
    push(row(3,1,.4,.3),row(5,8,.6,.01));
    const mesh=x.surfaceMesh();
    assert(mesh&&mesh.indices.length);
    const ys=mesh.vertices.filter((_,i)=>i%12===1);
    assert(ys.every(y=>Math.abs(1-y)<.06));
    push();assert.equal(x.surfaceMesh(),undefined);
});

test('Separate ribbons can change their index grouping while reusing one Lens batch',()=>{
    const sample=trial({mode:1});
    const {emit,set,advance,n,s}=sample;
    function burst(count){for(let i=0;i<count;i++)emit(v(i*.1,.1*(i%2),0),v());advance()}
    burst(4);
    const first=sample.surfaceMesh();
    emit(v(.6,.1,0),v());set('ribbonCount',2);
    const second=sample.surfaceMesh();
    assert.equal(first.indices.length,second.indices.length);
    assert.notDeepEqual(first.indices,second.indices);
    const raw=readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/lens.js','utf8');
    const slice=raw.slice(raw.indexOf('    function batches('),raw.indexOf('    function createLabel('));
    const indices=[],vertices=[];
    class MeshBuilder{
        getIndicesCount(){return indices.length}
        getVerticesCount(){return vertices.length/12}
        eraseIndices(){indices.length=0}
        eraseVertices(){vertices.length=0}
        appendIndices(next){indices.push(...next)}
        appendVerticesInterleaved(next){vertices.push(...next)}
        isValid(){return indices.every(x=>x>=0&&x<this.getVerticesCount())}
        getMesh(){return this}
        updateMesh(){assert(this.isValid())}
    }
    const visual={setRenderOrder(){}},entry={obj:{}};
    const batch=runInNewContext(slice+'\nbatches',{MeshBuilder,lightPass:null,MeshIndexType:{},MeshTopology:{},
        vec4:class{},child:()=>({createComponent:()=>visual}),texture(){},drawOrder:()=>0,BlendMode:{},
        script:{vertex:{clone:()=>({mainPass:{}})}}});
    const render=part=>batch(entry,s.doc,n,new Map([['strip',part]]));
    render(first);assert.deepEqual(indices,Array.from(first.indices));
    const initial=visual.mesh;
    render(second);assert.deepEqual(indices,Array.from(second.indices));
    assert.equal(visual.mesh,initial);
    batch(entry,s.doc,n,null);assert.equal(visual.enabled,false);
});

test('Paired restores retain afterglow, restore full slot history, and remove holes by swapping the last particle',()=>{
    const x=trial();
    x.set('dieWithParticles',false);x.set('minVertexDistance',.01);
    for(let i=0;i<3;i++){
        x.emit(v(i*.1),east,.2,1,100+i);
        x.advance(1,.025);
    }
    const buf=new Array(4),t=x.call('GetTrails');
    assert.equal(x.call('GetParticles',buf),3);
    buf[0].remainingLifetime=-1;
    x.advance(2,.025);
    x.call('SetParticlesAndTrails',buf,t,3,0);
    const check=new Array(4);
    assert.equal(x.call('GetParticles',check),3);
    assert.equal(check[0].remainingLifetime,0);
    const before=check[0].position.x;
    x.advance(1,.025);
    assert.equal(x.call('GetParticles',check),3);
    assert.equal(check[0].position.x,before);
    x.call('SetParticlesAndTrails',buf,t,1,2);
    assert.equal(x.call('get_particleCount'),3);
    assert.equal(x.bake().vertexCount,18);
    x.set('dieWithParticles',true);
    x.call('SetParticlesAndTrails',buf,t,3,0);
    assert.equal(x.call('GetParticles',check),2);
    assert.deepEqual(check.slice(0,2).map(p=>p.randomSeed),[102,101]);
    assert.equal(x.bake().vertexCount,10);
    x.call('SetParticlesAndTrails',buf,t,1,1);
    assert.equal(x.call('get_particleCount'),1);
    assert.throws(()=>x.call('SetParticlesAndTrails',buf,t,1,2));
});

test('Custom channels evaluate at the start of each Unity simulation substep',()=>{
    const x=trial(),module=x.call('get_customData');
    x.s.time.maximumParticleDeltaTime=.03;
    const data=(method,...args)=>x.s.call(module.$type,method,module,args);
    x.render('SetActiveVertexStreams',[0,1,2,3,4,34,38]);
    x.render('SetActiveTrailVertexStreams',[0,1,2,3,4,34,38]);
    x.render('set_normalDirection',.7);
    assert.equal(x.render('get_normalDirection'),.7);
    assert.equal(x.render('get_activeVertexStreamsCount'),7);
    const list=[];
    x.render('GetActiveVertexStreams',list);
    assert.deepEqual(list,[0,1,2,3,4,34,38]);
    data('set_enabled',true);
    data('SetMode',0,1);data('SetMode',1,2);
    data('SetVectorComponentCount',0,2);
    const line=x.s.curves.decode({$curve:[[0,.5,3.5,3.5],[1,4,3.5,3.5]]});
    data('SetVector',0,0,{mode:1,curveMultiplier:2,curveMax:line});
    data('SetVector',0,1,3);
    data('SetColor',1,{mode:0,colorMax:color(.5,.24,.75,.3)});
    assert.equal(data('GetMode',0),1);assert.equal(data('GetVectorComponentCount',0),2);
    assert.equal(data('GetVector',0,1).constantMax,3);
    assert.equal(data('GetColor',1).colorMax.a,.3);
    x.emit();x.advance();
    const read=()=>{
        const values=[];
        assert.equal(x.call('GetCustomParticleData',values,0),1);
        return values[0];
    };
    assert(Math.abs(read().x-1.175)<1e-5);
    const replacement=q(-2,4,7,5);
    x.call('SetCustomParticleData',[replacement],0);replacement.x=0;
    assert.equal(read().x,-2);
    function expect(body,value,z=0,w=0){
        const result=x.bake(0,body);
        assert.equal(result.tangents.length,result.v.length);
        assert(Math.abs(x.mesh.uv[0].z-value)<1e-5);
        assert.deepEqual(Array.from(ar(x.mesh.uv2[0])),[z,w,.5,.24]);
        assert.deepEqual(Array.from(ar(x.mesh.uv3[0])),[.75,.3]);
    }
    expect(true,1.175);expect(false,1.175);
    x.advance();
    assert(Math.abs(read().x-1.525)<1e-5);
    expect(true,1.525,7,5);expect(false,1.525,7,5);
    data('set_enabled',false);
    x.call('SetCustomParticleData',[q(.1,3,11,22)],0);x.advance();
    expect(true,.1,11,22);
    data('set_enabled',true);x.advance();expect(false,2.225,11,22);
    data('SetMode',0,0);x.advance();expect(true,2.225,11,22);
});

test('Straight strokes can share a quad without altering history, UVs or mesh bakes',()=>{
    const x=trial();
    x.s.time.maximumParticleDeltaTime=.03;
    x.emit(zero,v(.7,.6,.2),.09,1);
    x.set('minVertexDistance',.01);
    x.advance(15,.05);
    const raw=x.bake(),compact=x.surfaceMesh();
    assert.equal(raw.vertexCount,62);
    assert.equal(compact.indices.length,6);
    assert.deepEqual(x.bake(),raw);
    for(let j=0;j<raw.v.length;j++){
        const base=j%2*12,frac=raw.uv[j][0],vertices=compact.vertices;
        for(let k=0;k<3;k++){
            const val=vertices[base+k]*(1-frac)+vertices[base+24+k]*frac;
            assert(Math.abs(raw.v[j][k]-val*(k===2?-1:1))<5e-6);
        }
    }
    x.set('textureMode',2);
    assert.equal(x.surfaceMesh().indices.length,raw.i.length);
    x.set('textureMode',3);
    assert.equal(x.surfaceMesh().indices.length,raw.i.length);
    x.set('textureMode',0);
    x.f.cfg.trails.widthOverTrail={factor:1,max:x.s.curves.decode({$curve:[[0,1,-1,-1],[1,0,-1,-1]]})};
    assert.equal(x.surfaceMesh().indices.length,raw.i.length);
});

test('Draw simplification preserves both corners and straight return strokes',()=>{
    for(const v2 of [v(0,2),v(-2),v(2,.1,.01)]){
        const x=trial(),buf=[null];
        x.emit();
        x.advance(6);
        x.call('GetParticles',buf);
        buf[0].velocity=v2;
        x.call('SetParticles',buf);
        x.advance(2);
        const path=x.surfaceMesh();
        assert(path.indices.length>6);
        assert.equal(path.indices.length,x.bake().i.length);
    }
});

function cardsCase(kind){
    const x=trial(),atlas=x.call('get_textureSheetAnimation');
    const sheet=(op,...args)=>x.s.call(atlas.$type,op,atlas,args);
    const card=(name,u,y)=>{
        const s={$type:'Sprite',index:x.s.visual.sprites.length,name,texture:'poster',uv:[.5,.5,u,y]};
        x.s.visual.sprites.push(s);return s;
    };
    const a=card('a',0,0),b=card('b',.5,0),d=card('d',.5,.5);
    sheet('set_enabled',true);
    sheet('set_mode',1);
    sheet('AddSprite',a);sheet('AddSprite',b);sheet('AddSprite',d);
    if(kind===1)sheet('set_uvChannelMask',2);
    if(kind===2)sheet('set_uvChannelMask',0);
    if(kind===3)sheet('SetSprite',1,null);
    if(kind===4){sheet('set_mode',0);sheet('set_numTilesX',3)}
    sheet('set_frameOverTime',{$type:'ParticleSystem+MinMaxCurve',mode:1,curveMultiplier:1,
        curveMax:x.s.curves.decode({$curve:[[0,0,1,1],[1,1,1,1]]})});
    x.render('SetActiveVertexStreams',[0,1,2,3,4,5,8,9]);
    x.emit(zero,east,.1,1);
    return {x,sheet,a,b,d};
}

test('Sprite lists keep empty entries while sheet animation skips them and respects UV masks',()=>{
    for(const [kind,expected] of [
        [0,[.5,.5,.5,1]],[1,[0,1,.5,1]],[2,[0,1,0,1]],[3,[0,.5,.5,1]]
    ]){
        const {x,sheet,a,b,d}=cardsCase(kind);
        x.advance(8);
        x.bake(0,true);
        assert.deepEqual(Array.from(ar(x.mesh.uv[0])),expected);
        assert(Math.abs(x.mesh.uv2[0].y-(kind===3?.79992:1.19988))<1e-5);
        assert.equal(sheet('get_spriteCount'),3);
        assert.equal(sheet('GetSprite',0),a);
        assert.equal(sheet('GetSprite',1),kind===3?null:b);
        assert.equal(sheet('GetSprite',2),d);
        sheet('RemoveSprite',0);sheet('set_mode',0);
        assert.equal(sheet('get_spriteCount'),2);
        assert.equal(sheet('GetSprite',1),d);
        sheet('RemoveSprite',1);sheet('RemoveSprite',0);
        assert.equal(sheet('get_spriteCount'),0);
        assert.throws(()=>sheet('SetSprite',1,d));
        x.bake(0,true);
        assert.equal(x.mesh.vertexCount,4);
    }
});

test('Sheet cycles repeat curve time and pack each channel across the final tile',()=>{
    const {x,sheet}=cardsCase(4);
    x.s.time.maximumParticleDeltaTime=.03;
    sheet('set_numTilesX',4);sheet('set_numTilesY',2);
    sheet('set_startFrame',.47);
    sheet('set_cycleCount',2);
    sheet('set_frameOverTime',{$type:'ParticleSystem+MinMaxCurve',mode:1,curveMultiplier:1,
        curveMax:x.s.curves.decode({$curve:[[0,.15,.75,.75],[1,.9,.75,.75]]})});
    assert.equal(sheet('get_frameOverTimeMultiplier'),.9999);
    x.call('Clear',false);
    x.call('Play',false);
    x.emit(zero,east,.1,1);
    for(const [j,frame] of [4.95988,5.55982,6.15976,6.7597,7.35964,7.95958,.55952].entries()){
        x.bake(0,true);
        if(j===4)assert.deepEqual(Array.from(ar(x.mesh.uv[0])),[.75,.5,0,0]);
        assert(Math.abs(x.mesh.uv2[0].y-frame)<1e-5);
        assert(Math.abs(x.mesh.uv2[0].x-frame%1)<1e-5);
        x.advance();
    }
});

function axisCase(axis=null,euler=false){
    const x=trial({renderer:'Mesh'});
    x.set('enabled',false);
    const points=Buffer.alloc(82);
    for(let i=0;i<3;i++){
        points.writeFloatLE(1,20+4*i);
        points.writeUInt16LE(65535,40+14*i+2*i);
        points.writeInt8(127,46+14*i+i);
    }
    x.s.doc.meshes=[{v:points.toString('base64'),i:'AAABAAIA'}];
    x.s.adapter.bytes=s=>Buffer.from(s,'base64');
    const c=x.f.cfg;
    c.align='Local';c.models=[{id:0,radius:1}];
    const params=x.s.zero('ParticleSystem+EmitParams');
    const put=(k,a)=>x.s.call(params.$type,'set_'+k,params,[a]);
    put('position',zero);put('velocity',east);put('startLifetime',1);put('startSize',.2);
    put('randomSeed',11);
    if(axis)put('axisOfRotation',axis);
    if(euler)put('rotation3D',v(0,0,90));
    else put('rotation',90);
    x.render('SetActiveVertexStreams',[0,1,4,48]);
    x.call('Emit',params,1);
    return x;
}

test('Axis rotation is normalized for mesh orientation but remains raw in particle and material channels',()=>{
    // First vertex of a three-axis mesh after one 20 ms Unity step.
    for(const [axis,angles,first] of [
        [v(1),false,[.34,.05,.3]],
        [v(0,2),false,[.14,.05,.1]],
        [v(.6,.8,0),false,[.212,.146,.14]],
        [v(1),true,[.14,.25,.3]]
    ]){
        const x=axisCase(axis,angles);
        x.advance(1,.02);
        const mesh=x.bake(0,true);
        assert(len(sub(v(...mesh.v[0]),v(...first)))<1e-6);
        assert.deepEqual([x.mesh.uv[0].z,x.mesh.uv[0].w,x.mesh.uv2[0].x],Array.from(ar(axis)));
        assert.equal(x.mesh.layout.at(-1)[2],1);
        const rows=[null];
        x.call('GetParticles',rows);
        assert.deepEqual(Array.from(ar(rows[0].axisOfRotation)),Array.from(ar(axis)));
        x.call('SetParticles',rows,1);
        assert(len(sub(v(...x.bake(0,true).v[0]),v(...first)))<1e-6);
    }
    const {s}=trial(),params=s.zero('ParticleSystem+EmitParams');
    s.call(params.$type,'set_axisOfRotation',params,[v(1)]);
    s.call(params.$type,'ResetAxisOfRotation',params,[]);
    assert.equal(params.axisOfRotation,undefined);
});

test('Impulse and accumulated noise can be read independently of visual position gain',()=>{
    const x=trial(),noise=x.call('get_noise');
    x.s.call(noise.$type,'set_enabled',noise,[true]);
    x.render('SetActiveVertexStreams',[0,4,41,44]);
    x.f.cfg.noise.positionAmount=0;
    x.emit();
    x.advance(1,.02);
    x.bake(0,true);
    const a=x.mesh.uv[0],b=x.mesh.uv2[0];
    const impulse=v(b.y,b.z,b.w),sum=v(a.z,a.w,b.x);
    assert(len(impulse)>1e-6);
    assert(len(sub(sum,polyMath().scale(impulse,.02)))<1e-6);
    assert(Math.abs(x.f.items[0].p.x-.14)<1e-6);
});

test('The signed particle replay agrees with all Unity mesh and material measurements',async()=>{
    const {verifyFlight}=await import('../tools/particle-trails.mjs');
    const report=verifyFlight();
    assert.equal(report.comparison.observed.length,24);
    assert.equal(report.comparison.export[0].scalars,34640);
    const altered=structuredClone(report);
    altered.comparison.observed[2][13][7]+=10;
    assert.throws(()=>verifyFlight(altered));
    const partial=structuredClone(report);
    partial.comparison.observed.pop();
    assert.throws(()=>verifyFlight(partial));
});

test('The original sample submits trails before the explosion destroys itself',async()=>{
    const {verifyShot}=await import('../tools/rebinding-shot.mjs');
    const report=verifyShot();
    for(const bad of [{hit:0},{draws:0},{burst:49},{peak:98},{cleanup:1},{source:100}]){
        const altered=structuredClone(report);
        Object.assign(altered.comparison.observed,bad);
        assert.throws(()=>verifyShot(altered));
    }
    const altered=structuredClone(report);
    altered.comparison.impact.fps++;
    assert.throws(()=>verifyShot(altered));
});

test('Legacy vertex flags share the active list, preserve order and leave trail channels intact',()=>{
    const {render}=trial();
    const list=k=>{const a=[];render(k||'GetActiveVertexStreams',a);return a};
    const trails=list('GetActiveTrailVertexStreams');
    const all=0x7fffffff;
    render('SetActiveVertexStreams',[0,1,3,4]);
    render('EnableVertexStreams',all);
    const sequence=[0,1,3,4,2,5,8,9,10,11,14,16,19,21,22,34,38,25,27];
    assert.deepEqual(list(),sequence);
    render('EnableVertexStreams',all);assert.deepEqual(list(),sequence);
    assert.equal(render('GetEnabledVertexStreams',all),0x3fff);
    assert.equal(render('AreVertexStreamsEnabled',all),0);
    assert.equal(render('AreVertexStreamsEnabled',0x3fff),1);
    render('DisableVertexStreams',all);
    assert.deepEqual(list(),[25,53]);
    render('SetActiveVertexStreams',[0,5,21]);
    render('EnableVertexStreams',32|1024);
    assert.deepEqual(list(),[0,5,21]);
    assert.equal(render('GetEnabledVertexStreams',32|64|1024),32|1024);
    assert.deepEqual(list('GetActiveTrailVertexStreams'),trails);
});

test('Particle and trail stream getters retain native position bookkeeping',()=>{
    const {render}=trial();
    for(const key of ['','Trail']){
        for(const [input,expected] of [[[],[0]],[[4],[4,53]],[[0,4],[0,4]],[[21,4],[21,4,53]]]){
            render('SetActive'+key+'VertexStreams',input);
            assert.equal(render('get_active'+key+'VertexStreamsCount'),expected.length);
            const out=[33];
            render('GetActive'+key+'VertexStreams',out);
            assert.deepEqual(out,expected);
        }
    }
});

function snapshots(){
    const x=trial(),pair={},vertices=x.s.ref(pair,'vertices'),indices=x.s.ref(pair,'indices');
    x.render('set_applyActiveColorSpace',false);
    const emit=()=>{
        x.emit(v(1,2,3),v(2,-3,1),.25,3,44,[32,64,96,128]);
        x.emit(v(-2,1,-1),v(2,-3,1),.5,3,57,[128,255,255,255]);
    };
    return {...x,pair,vertices,indices,emit};
}
const floats=(tex,count,offset=0)=>Array.from({length:count},(_,i)=>tex.view.getFloat32((offset+i)*4,true));
test('particle textures preserve winding, float positions, color bits and ref identity',()=>{
    const x=snapshots(),{pair,vertices,indices}=x;
    assert.equal(x.render('BakeTexture',vertices,indices,x.cam,4),0);
    assert.deepEqual(pair,{});
    x.emit();
    assert.equal(x.render('BakeTexture',vertices,4),12);
    const t=pair.vertices;
    assert.equal(x.render('BakeTexture',vertices,indices,4),12);
    assert.equal(pair.vertices,t);
    assert.deepEqual([t.width,t.height,t.format,t.graphicsFormat,t.mipmapCount,t.filter,t.wrap,t.readable],[27,22,18,49,1,0,1,true]);
    assert.deepEqual(floats(t,3),[.875,2.125,3]);
    assert.ok(Math.abs(floats(t,1,5)[0]+1)<1e-6);
    assert.deepEqual(floats(t,2,7),[0,1]);
    assert.equal(t.view.getUint32(24,true),0x80604020);
    assert.equal(t.view.getUint32(4*(4*9+6),true),0xffffff80);
    assert.deepEqual(floats(pair.indices,12),[0,1,2,0,2,3,4,5,6,4,6,7]);
    assert.deepEqual([pair.indices.width,pair.indices.height,pair.indices.format],[12,11,18]);
    assert.equal(x.render('BakeTexture',vertices,x.cam,8),12);
    assert.deepEqual(floats(pair.vertices,3,9),[-2.25,1.25,-1]);
    assert.equal(x.render('BakeTexture',vertices,indices,x.cam,20),12);
    assert.deepEqual([pair.indices.format,pair.indices.graphicsFormat],[19,50]);
    assert.deepEqual(floats(pair.indices,24),[0,0,1,0,2,0,2,0,3,0,0,0,0,1,1,1,2,1,2,1,3,1,0,1]);
});

test('particle vertex stream words are interleaved by active width, with no row splits',()=>{
    const x=snapshots(),{pair,vertices,indices}=x;
    x.emit();
    x.render('SetActiveVertexStreams',[0,4,19,14,21]);
    assert.equal(x.render('BakeTexture',vertices,indices,x.cam,4),12);
    const t=pair.vertices;
    assert.deepEqual([t.width,t.height],[36,22]);
    assert.deepEqual(floats(t,12),[.875,2.125,3,0,1,2,-3,1,.25,.25,.25,0]);
    assert.deepEqual(floats(t,12,48),[-2.25,1.25,-1,0,1,2,-3,1,.5,.5,.5,0]);
    assert.equal(x.render('BakeTexture',vertices,x.cam,8),12);
    assert.deepEqual(floats(pair.vertices,12,12),[-2.25,1.25,-1,0,1,2,-3,1,.5,.5,.5,0]);
});
test('baked texture and mesh share trail geometry and indices, including the moving endpoint',()=>{
    const x=snapshots(),{pair,vertices,indices}=x;
    x.emit();x.advance(5,.1);
    const {v:positions,i:faces,uv,colors}=x.bake();
    assert.ok(positions.length>4);
    assert.equal(x.render('BakeTrailsTexture',vertices,indices,x.cam,4),faces.length);
    assert.deepEqual([pair.indices.width,pair.indices.height],[17,16]);
    assert.deepEqual(floats(pair.indices,faces.length),Array.from(faces));
    const t=pair.vertices;
    for(let i=0;i<positions.length;i++){
        assert.deepEqual(floats(t,3,6*i),Array.from(positions[i],Math.fround));
        assert.deepEqual(floats(t,2,6*i+4),Array.from(uv[i],Math.fround));
        assert.deepEqual(Array.from(t.data.slice(i*24+12,i*24+16)),Array.from(colors[i]));
    }
    assert.equal(x.render('BakeTrailsTexture',vertices,indices,4),faces.length);
    assert.equal(t,pair.vertices);
});
test('failed particle output requests preserve the original target',()=>{
    const x=snapshots(),{pair,vertices,indices}=x;
    x.emit();
    x.render('BakeTexture',vertices,4);
    pair.indices=pair.vertices;
    const bytes=pair.vertices.data.slice();
    assert.throws(()=>x.render('BakeTexture',vertices,indices,4),e=>e.managed&&e.$type==='System.ArgumentException');
    assert.deepEqual(pair.vertices.data,bytes);
    assert.throws(()=>x.render('BakeTexture',vertices,null,4),e=>e.managed&&e.$type==='System.ArgumentNullException');
    const y=trial({renderer:'Mesh'});
    assert.throws(()=>y.render('BakeTexture',y.s.ref({},'a'),4),e=>e.managed&&e.$type==='System.InvalidOperationException');
});

test('billboard bakes grow at the last free slot, preserve the ref and clear the unused tail',()=>{
    const x=snapshots(),{pair,vertices,indices,call,render}=x;
    call('set_maxParticles',256);
    x.set('enabled',false);
    render('SetActiveVertexStreams',[0,4]);
    x.emit();
    const records=[null,null];
    assert.equal(call('GetParticles',records,2),2);
    let v,i;
    for(const [count,w,h,iw,ih] of [[1,20,17,12,11],[16,20,17,12,11],
        [17,30,22,12,11],[22,30,22,17,16],[32,30,22,17,16],
        [129,55,53,30,30],[1,55,53,30,30],[0,55,53,30,30]]){
        call('SetParticles',Array.from({length:count},(_,n)=>records[n%2]),count);
        assert.equal(render('BakeTexture',vertices,indices,x.cam,4),count*6);
        if(!v){v=pair.vertices;i=pair.indices}
        assert.equal(pair.vertices,v);assert.equal(pair.indices,i);
        assert.deepEqual([v.width,v.height,i.width,i.height],[w,h,iw,ih],String(count));
        if(count){
            assert.ok(v.data.subarray(4*5*4*count).every(x=>x===0));
            assert.ok(i.data.subarray(6*4*count).every(x=>x===0));
        }
    }
});
