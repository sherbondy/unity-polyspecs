import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const M=polyMath(),R='Rendering.',T=R+'CullingResults';
function scope(){
    const scene={v:1,features:true,commands:true,compute:{},buffers:true,targets:{},values:true,resourceIndex:true,
        entityBits:64,probes:{min:16,max:512,decode:[1,1,0,0]},camera:1,aspect:4/3,
        cullingResults:{lightStride:144,probeStride:144},
        nodes:[
            {id:1,camera:true,tag:'MainCamera',name:'View',p:[1,2,-3],projection:{
                size:6,ortho:false,fov:60,aspect:4/3,near:.5,far:20,mask:-1}},
            {id:2,name:'Sun',light:{type:'Directional',color:[.25,.5,.75,1],intensity:2}},
            {id:3,name:'Red',p:[1,2,2],light:{type:'Point',range:1,color:[1,0,0,1],intensity:3}},
            {id:4,name:'Spot',p:[1,2,-1],light:{type:'Spot',range:3,angle:60,inner:35}},
            {id:5,name:'Room',p:[1,2,1],reflection:{mode:2,center:[0,1,0],size:[6,5,4],
                importance:7,blendDistance:.75,boxProjection:true}},
            {id:6,name:'Cube',active:true,visible:true,p:[1,2,3],layer:5,kind:'MeshRenderer',
                filter:true,bounds:{center:[0,0,0],size:[1,1,1]},parts:[{color:[1,1,1,1]}]},
        ]};
    const s=polyScene(scene,[]),n=s.find('View');
    s.screen.width=800;
    s.features.open(n,n,true);
    const params=()=>{
        const obj={};assert.equal(s.features.parameters(n,s.ref(obj,'data')),1);return obj.data;
    };
    return {s,n,params,cull:p=>s.features.contextCall('Cull',[p]),
        call:(r,k,...args)=>s.call(T,k,r,args),get:(r,k)=>s.call(T,'get_'+k,r,[])};
}
test('culling parameters preserve the camera snapshot when a copy changes fixed buffers',()=>{
    const {s,n,params}=scope();
    const p=params(),b=M.copy(p),face={$type:'Plane',normal:M.v(0,1,0),distance:2};
    const plane=(key,op,x,i,val)=>s.call(R+key,op,x,[i,val]);
    const lens=(x,op,i,val)=>plane('ScriptableCullingParameters',op,x,i,val);
    const camera=(x,op,i,val)=>plane('CameraProperties',op,x.cameraProperties,i,val);
    assert.equal(p.lodParameters.m_CameraPixelHeight,600);
    assert.equal(p.cullingPlaneCount,6);
    assert.equal(lens(p,'GetLayerCullingDistance',0),17);
    lens(b,'set_splitPlaneCount',3);
    lens(b,'SetSplitCullingPlane',1,face);
    camera(b,'SetCameraCullingPlane',2,face);
    camera(b,'SetShadowCullingPlane',5,face);
    face.distance=72;
    assert.equal(lens(b,'GetSplitCullingPlane',1).distance,2);
    assert.equal(camera(b,'GetShadowCullingPlane',5).distance,2);
    assert.notEqual(camera(p,'GetShadowCullingPlane',5).distance,2);
    assert.notEqual(camera(p,'GetCameraCullingPlane',2).distance,2);
    assert.throws(()=>camera(b,'SetShadowCullingPlane',6,face),/index/);
    assert.throws(()=>lens(p,'GetSplitCullingPlane',0),/index/);
    assert.throws(()=>lens(b,'set_splitPlaneCount',11),/ten/);
    s.features.close(n);
});

test('visible records have player-space transforms, independently owned maps and frame-scoped storage',()=>{
    const {s,n,params,cull,call,get}=scope();
    const r=cull(params()),alias=M.copy(r);
    const lights=get(r,'visibleLights'),probes=get(alias,'visibleReflectionProbes');
    const [sun,spot,red]=s.buffers.toArray(lights);
    assert.deepEqual([sun.m_LightType,spot.m_LightType,red.m_LightType],[1,0,2]);
    assert.equal(s.resources.call('EntityIdToObject',red.m_EntityId),s.find('Red').components.Light);
    assert.equal(spot.m_LocalToWorldMatrix.m23,-1);
    assert.ok(Math.abs(spot.m_ScreenRect.width-.45)<1e-5);
    assert.ok(Math.abs(red.m_ScreenRect.height-.4330127)<1e-5);
    assert.equal(sun.m_FinalColor.a,2);
    assert.equal(s.buffers.toArray(probes)[0].m_Bounds.center.y,3);
    assert.equal(get(r,'lightAndReflectionProbeIndexCount'),3);
    const map=call(r,'GetLightIndexMap',2);
    s.buffers.put(map,0,-1);
    assert.equal(get(r,'lightIndexCount'),2);
    call(r,'SetLightIndexMap',map);
    assert.equal(get(alias,'lightIndexCount'),1);
    const fresh=cull(params());
    assert.equal(get(fresh,'lightIndexCount'),2);
    assert.equal(call(r,'Equals',alias),1);
    assert.equal(call(r,'Equals',fresh),0);
    s.features.close(n);
    assert.throws(()=>s.buffers.toArray(lights));
    assert.throws(()=>get(r,'visibleReflectionProbes'),/expired/);
    assert.deepEqual(Array.from(s.buffers.toArray(map)),[-1,1,2]);
    s.buffers.dispose(map);
});

test('culling flags, custom planes and mask changes apply independently on the next cull',()=>{
    const {s,n,params,cull,get}=scope();
    const count=(r,k)=>s.buffers.toArray(get(r,k)).length;
    const p=params();
    p.cullingOptions|=128;
    assert.equal(count(cull(p),'visibleReflectionProbes'),0);
    p.cullingOptions&=~4;
    assert.equal(count(cull(p),'visibleLights'),0);
    const q=params();
    q.cullingMask=1;
    const masked=cull(q);
    assert.equal(count(masked,'visibleLights'),3);
    assert.equal(get(masked,'lightIndexCount'),0);
    q.cullingMask=-1;
    q.cullingPlaneCount=1;
    for(const [z,normal,off]of [[2.45,3,0],[2.48,2,1],[3,1,2],[4,1,1],[6,1,0]]){
        q.planes=[{$type:'Plane',normal:M.v(0,0,1),distance:-z}];
        const r=cull(q);
        assert.equal(count(r,'visibleLights'),normal);
        assert.equal(count(r,'visibleOffscreenVertexLights'),off);
    }
    s.features.close(n);
});
test('shadow casters, spot and cubemap splits are camera snapshots',()=>{
    const {s,n,params,cull,call}=scope();
    const box={},ref=k=>s.ref(box,k);
    const spot=s.find('Spot'),red=s.find('Red'),cube=s.find('Cube');
    for(const light of [spot,red,s.find('Sun')])light.light.shadows=1;
    spot.light.range=6;
    const r=cull(params());
    red.light.range=4;red.light.shadows=0;spot.light.angle=35;
    s.move(cube,M.v(50,0,50));
    assert.equal(call(r,'GetShadowCasterBounds',2,ref('b')),1);
    assert.deepEqual(box.b.center,M.v(1,2,3));
    const args=[ref('v'),ref('p'),ref('split')];
    assert.equal(call(r,'ComputeSpotShadowMatricesAndCullingPrimitives',1,...args),1);
    assert.equal(box.split.m_CullingPlaneCount,6);
    assert.ok(Math.abs(box.p.m00-Math.sqrt(3))<1e-5);
    assert.equal(box.split.m_CullingSphere.w,-Infinity);
    assert.equal(box.v.m23,-1);
    for(let i=0;i<6;i++){
        assert.equal(call(r,'ComputePointShadowMatricesAndCullingPrimitives',2,i,0,...args),1);
        assert.equal(box.v['m2'+(i>>1)],i%2?1:-1);
        assert.ok(Math.abs(box.p.m22+1.49382722)<1e-5);
        assert.equal(box.split.m_CullingPlaneCount,6);
        assert.ok(Math.abs(box.split.planes[4].distance+box.v.m23+.2)<1e-5);
        assert.ok(Math.abs(box.split.planes[5].distance-box.v.m23-1.01)<1e-5);
    }
    assert.equal(call(cull(params()),'GetShadowCasterBounds',2,ref('b')),0);
    assert.deepEqual(box.b.extents,M.v());
    s.features.close(n);
});

test('directional cascades retain light-space texels and individual culling ranges',()=>{
    const {s,n,params,cull,call}=scope();
    const box={},ref=k=>s.ref(box,k),p=params();
    s.find('Sun').light.shadows=1;
    const r=cull(p),values=[1.70042491,3.5293746,6.577624,12.6741228],lo=[.5,1.76713371,3.66783428,6.83566856];
    for(let i=0;i<4;i++){
        const ok=call(r,'ComputeDirectionalShadowMatricesAndCullingPrimitives',0,i,4,M.v(.1,.25,.5),1024,0,ref('v'),ref('p'),ref('s'));
        assert.equal(ok,1);
        assert.equal(box.s.m_CullingPlaneCount,5);
        assert.ok(Math.abs(box.s.m_CullingSphere.w-values[i])<1e-5);
        assert.ok(Math.abs(box.s.m_CullingNearPlane-lo[i])<1e-5);
        assert.ok(Math.abs(box.s.m_CullingMatrix.m03*512-Math.round(box.s.m_CullingMatrix.m03*512))<1e-5);
        assert.ok(Math.abs(box.p.m22+.9090909/values[i])<1e-5);
    }
    p.cullingOptions&=~64;
    assert.equal(call(cull(p),'GetShadowCasterBounds',0,ref('b')),0);
    s.features.close(n);
});

test('both index uploads pack remapped light and probe runs without overwriting the remaining capacity',()=>{
    const {s,n,params,cull,call,get}=scope();
    const r=cull(params());
    const set=(name,values)=>{
        const a=s.buffers.fromValues('Unity.Collections.NativeArray`1',values.length,2,0,4,values);
        call(r,'Set'+name+'IndexMap',a);
        s.buffers.dispose(a);
    };
    set('Light',[78,42,21]);
    set('ReflectionProbe',[12]);
    assert.equal(get(r,'lightAndReflectionProbeIndexCount'),3);
    const upload=buffer=>call(r,'FillLightAndReflectionProbeIndices',buffer);
    for(const [type,argv]of [['GraphicsBuffer',[16,5,4]],['ComputeBuffer',[5,4]]]){
        const b=s.call(type,'.ctor',null,argv),values=new Int32Array(b.data.buffer);
        values.fill(-27);
        upload(b);
        assert.deepEqual(Array.from(values),[78,21,12,-27,-27]);
        s.compute.storage.release(b);
        assert.throws(()=>upload(b),/released/);
    }
    const short=s.call('ComputeBuffer','.ctor',null,[2,4]);
    short.data.fill(55);
    assert.throws(()=>upload(short),/small/);
    assert.ok(short.data.every(x=>x===55));
    s.compute.storage.release(short);
    s.features.close(n);
});

test('shadow casters project into the receiver frustum from offscreen and behind the eye',()=>{
    const {s,n,params,cull,call}=scope();
    const sun=s.find('Sun'),cube=s.find('Cube'),box={},output=s.ref(box,'b');
    sun.light.shadows=1;
    sun.light.shadowStrength=0;
    s.find('Red').light.shadows=1;
    const cast=(x,z,index=0)=>{
        s.move(cube,M.v(1+x,2,z-3));
        return call(cull(params()),'GetShadowCasterBounds',index,output);
    };
    assert.equal(cast(14,2),1);
    assert.equal(box.b.center.x,15);
    assert.equal(cast(17,2),0);
    assert.equal(cast(0,-21),1);
    assert.equal(cast(0,21),0);
    assert.equal(cast(1.5,5,2),0);
    assert.equal(cast(1.49,5,2),1);
    s.call('Transform','set_rotation',sun.components.Transform,[s.call('Quaternion','Euler',null,[0,90,0])]);
    assert.equal(cast(8,3),0);
    assert.equal(cast(-8,3),1);
    cube.renderFlags=[0];
    assert.equal(cast(-8,3),0);
    s.features.close(n);
});

test('cascade ratios cover the extended near interval independently of the shadow camera projection',()=>{
    const {s,n,cull,params,call}=scope(),box={},ref=k=>s.ref(box,k);
    s.find('Sun').light.shadows=1;
    const p=params(),lo=[-1,3.09381676,7.18763351],radius=[4.13902473,7.796924,12.6741228];
    p.shadowNearPlaneOffset=1.5;
    const r=cull(p);
    for(let i=0;i<3;i++){
        const ok=call(r,'ComputeDirectionalShadowMatricesAndCullingPrimitives',0,i,3,M.v(.3,.6,.85),512,.2,
            ref('v'),ref('p'),ref('s'));
        assert.equal(ok,1);
        assert.ok(Math.abs(box.s.m_CullingNearPlane-lo[i])<1e-5);
        assert.ok(Math.abs(box.s.m_CullingSphere.w-radius[i])<1e-5);
    }
    s.features.close(n);
});

test('renderer list preparation follows the list identity, lifetime and visible passes',()=>{
    const {s,n,params,cull}=scope();
    const results=cull(params());
    const make=mask=>s.features.contextCall('CreateRendererList',[{
        cullingResults:results,drawSettings:{},
        filteringSettings:{layerMask:mask,renderingLayerMask:-1,renderQueueRange:{lowerBound:0,upperBound:5000}}
    }]);
    const query=x=>s.features.contextCall('QueryRendererListStatus',[x]);
    const a=make(32),b=make(1),c=make(-1);
    assert.deepEqual([a,b,c].map(query),[-2,-2,-2]);
    s.features.contextCall('PrepareRendererListsAsync',[[a,b,a]]);
    assert.deepEqual([a,b,c].map(query),[1,0,-2]);
    s.find('Cube').forceRenderingOff=true;
    const d=make(32);
    s.features.contextCall('PrepareRendererListsAsync',[[d]]);
    assert.deepEqual([a,b,c,d].map(query),[1,0,-2,0]);
    s.features.close(n);
    s.features.open(n,n,true);
    assert.equal(query(a),-2);
    assert.throws(()=>s.features.drawList(a),/Expired renderer list/);
    s.features.close(n);
});
test('DrawRenderers snapshots one state, RenderType or custom pass tags before disposing temporary arrays',()=>{
    const {s,n,params,cull}=scope();
    const tag=name=>({$type:R+'ShaderTagId',$struct:true,name});
    const depth=compareFunction=>({$type:R+'RenderStateBlock',$struct:true,mask:4,
        depthState:{$type:R+'DepthState',$struct:true,compareFunction,writeEnabled:0}});
    const native=values=>s.buffers.fromValues('Unity.Collections.NativeArray`1',values.length,2,null,4,values);
    const tags=native([tag('Different'),tag('Opaque')]),modes=native([tag('SRPDefaultUnlit')]),stages=native([tag('Base')]);
    const states=native([depth(1),depth(8)]),single=native([depth(3)]);
    const cube=s.find('Cube'),part=cube.parts[0],m=s.visual.getMaterial(part,false);
    m.shader={$type:'Shader',name:'Test/Lit'};
    s.doc.shaderInfo={[m.shader.name]:{main:'srpdefaultunlit',tags:{rendertype:'opaque'},activePasses:[{stage:'Base'}]}};
    const filter={layerMask:32,renderingLayerMask:-1,renderQueueRange:{lowerBound:0,upperBound:5000}};
    const draw={tags:[tag('SRPDefaultUnlit')],sortingSettings:{criteria:1}};
    const r=cull(params());
    const submit=(...args)=>s.features.contextCall('DrawRenderers',[r,draw,filter,...args]);
    const a=depth(7);
    submit(a);a.depthState.compareFunction=1;
    submit(tags,states);
    submit(tag('LightMode'),true,modes,single);
    submit(tag('Stage'),true,stages,single);
    submit(depth(1));
    const list=s.features.contextCall('CreateRendererList',[{cullingResults:r,drawSettings:draw,
        filteringSettings:filter,tagName:tag('RenderType'),isPassTagName:0,tagValues:tags,stateBlocks:states}]);
    assert.throws(()=>submit(tags,single),x=>x.$type==='System.ArgumentException');
    assert.throws(()=>s.features.contextCall('CreateRendererList',[{cullingResults:r,drawSettings:draw,
        filteringSettings:filter,stateBlocks:states}]),x=>x.$type==='System.ArgumentException');
    for(const x of [tags,modes,states,single,stages])s.buffers.dispose(x);
    s.features.drawList(list);
    assert.deepEqual([...s.commands.draws].map(x=>x.stateBlock?.depthState.compareFunction),[7,8,3,3,8]);
    s.features.close(n);
});

test('authored shadow flags apply on first cull before accessing the Renderer',()=>{
    const {s,n,cull,params,call}=scope();
    const box={},sun=0,cube=s.find('Cube'),bounds=()=>call(cull(params()),'GetShadowCasterBounds',sun,s.ref(box,'a'));
    s.find('Sun').light.shadows=1;
    cube.raw.renderFlags=[0,true,true,1,1];
    assert.equal(bounds(),0);
    cube.renderFlags=[1,true,true,1,1];
    assert.equal(bounds(),1);
    assert.deepEqual(Array.from(['x','y','z'],k=>s.call('Bounds','get_size',box.a,[])[k]),[1,1,1]);
    assert.equal(s.call('Bounds','get_min',box.a,[]).z,2.5);
    assert.equal(s.call('Bounds','get_max',box.a,[]).z,3.5);
    box.a.size.x=23;
    assert.equal(bounds(),1);
    assert.equal(box.a.size.x,1);
    cube.renderFlags[0]=0;
    assert.equal(bounds(),0);
    assert.equal(box.a.max.z,0);
    s.features.close(n);
});

function contextScene(){
    const s=polyScene({v:1,aspect:4/3,camera:1,viewportWidth:800,types:{Marker:{OnRenderObject:0}},
        commands:true,renderHooks:true,pipelineHooks:true,values:true,
        targets:{z:-.5,w:.5,textureY:-1},textureInfo:{small:{width:240,height:160}},
        nodes:[
            {id:1,camera:true,tag:'MainCamera',name:'View',p:[1,2,-3],projection:{
                size:6,ortho:false,fov:60,aspect:4/3,near:.5,far:20,mask:-1}},
            {id:2,camera:true,name:'Inset',p:[3,10,20],projection:{
                size:5,ortho:true,fov:60,aspect:1.5,near:.3,far:1000,mask:0}},
            {id:3,name:'A'},{id:4,name:'B'}]},[]);
    s.screen.width=800;
    const api=(type,k,t,...args)=>s.call(type,k,t,args);
    const n=s.find('View'),a=s.find('A'),b=s.find('B'),inset=s.find('Inset');
    const command=(name,...args)=>api(R+'ScriptableRenderContext',name,s.commands.context,...args);
    const pool=(name,arg)=>api(R+'CommandBufferPool',name,null,arg);
    const shader=(name,...args)=>api('Shader',name,null,...args);
    const vector=name=>M.ar(shader('GetGlobalVector',name));
    const camera=()=>api('Camera','get_current',null);
    const visit=f=>s.commands.frame([n],()=>f(command));
    return {s,n,a,b,inset,api,pool,shader,vector,camera,visit};
}

test('SRP submissions own the recorded commands and run against the current set of callbacks',()=>{
    const {s,a,b,api,pool,shader,camera,visit}=contextScene();
    const marker={$type:'Marker',$running:true};
    const log=[],value=()=>shader('GetGlobalFloat','_Proof');
    const cb=pool('Get','Ordered'),record=(name,...args)=>api(R+'CommandBuffer',name,cb,...args);
    s.hook=(n,name)=>{
        if(name==='OnRenderObject'&&n.scripts.some(x=>x.$running&&!x.$dying))log.push([n.name,value(),camera()?.$node?.name]);
    };
    shader('SetGlobalFloat','_Proof',-20);
    const has='HasInvokeOnRenderObjectCallbacks',invoke='InvokeOnRenderObjectCallback';
    visit(send=>{
        assert.equal(send(has),0);
        a.scripts.push(marker);
        assert.equal(send(has),1);
        marker.$running=false;
        assert.equal(send(has),0);
        marker.$running=true;
        record('SetGlobalFloat','_Proof',4);
        send('ExecuteCommandBuffer',cb);
        record('Clear');
        send(invoke);
        record('InvokeOnRenderObjectCallbacks');
        record('SetGlobalFloat','_Proof',5);
        send('ExecuteCommandBuffer',cb);
        record('Clear');
        send(invoke);
        pool('Release',cb);
        b.scripts.push({$type:'Marker',$running:true});
        assert.deepEqual(log,[]);
        assert.equal(value(),-20);
        send('Submit');
        assert.equal(value(),5);
        assert.deepEqual(log,[4,4,5].flatMap(x=>[['A',x,undefined],['B',x,undefined]]));
        send('Submit');
        assert.equal(log.length,6);
        send(invoke);
        marker.$running=false;
        b.scripts[0].$dying=true;
        assert.equal(send(has),0);
        send('Submit');
        assert.equal(log.length,6);
    });
});

test('camera setup reads the submitted view, viewport, projection and render texture without selecting Camera.current',()=>{
    const {s,n,inset,visit,camera,vector,shader,api}=contextScene();
    const matrix=k=>shader('GetGlobalMatrix',k);
    const near=(a,b)=>assert.ok(Math.abs(a-b)<.00001*Math.max(1,Math.abs(b)),a+' != '+b);
    const equal=(name,...v)=>v.forEach((value,i)=>near(vector(name)[i],value));
    const set=(name,v)=>api('Camera','set_'+name,inset.components.Camera,v);
    visit(send=>{
        send('SetupCameraProperties',n.components.Camera);
        equal('_WorldSpaceCameraPos',0,0,0,0);
        send('Submit');
        equal('_WorldSpaceCameraPos',1,2,-3,0);
        equal('_ScreenParams',800,600,1.00125,1.00166667);
        equal('_ProjectionParams',1,.5,20,.05);
        equal('_ZBufferParams',39,1,1.95,.05);
        equal('unity_OrthoParams',8,6,0,0);
        assert.equal(camera(),null);
        const info=inset.projection;
        send('SetupCameraProperties',inset.components.Camera,1,1);
        // Unity reads the render target and the pose when processing Submit.
        info.target='small';
        info.rect=[.25,.125,.5,.5];
        set('worldToCameraMatrix',api('Matrix4x4','TRS',null,M.v(3,4,5),M.q(),M.v(1,1,-1)));
        assert.equal(matrix('unity_MatrixV').m23,-3);
        api('Camera','SetupCurrent',null,n.components.Camera);
        send('Submit');
        assert.equal(camera(),n.components.Camera);
        equal('_WorldSpaceCameraPos',-3,-4,5,0);
        equal('_ScreenParams',120,80,1.00833333,1.0125);
        equal('_ProjectionParams',-1,.3,1000,.001);
        equal('unity_OrthoParams',7.5,5,0,1);
        near(matrix('unity_MatrixV').m23,5);
        near(matrix('unity_MatrixInvV').m03,-3);
        near(matrix('unity_MatrixVP').m13,-.800000012);
        near(matrix('unity_WorldToCamera').m23,-5);
        near(matrix('unity_CameraToWorld').m23,5);
        near(matrix('unity_CameraProjection').m11,.2);
        near(matrix('unity_CameraInvProjection').m00,7.49999952);
        near(matrix('glstate_matrix_projection').m11,-.2);
        // These are specifically managed by the active pipeline.
        near(matrix('unity_MatrixInvVP').m00,1);
        equal('_ScreenSize',0,0,0,0);
        set('projectionMatrix',api('Matrix4x4','Perspective',null,37,2,.5,31));
        send('SetupCameraProperties',inset.components.Camera,0);
        send('Submit');
        equal('_ProjectionParams',-1,.5,31,.0322580263);
        equal('unity_OrthoParams',7.5,5,0,0);
        near(matrix('unity_CameraProjection').m00,1.49434245);
        near(matrix('glstate_matrix_projection').m11,-2.98868489);
    });
});

test('view overrides persist across context buffers, while a second camera setup replaces them',()=>{
    const {s,n,inset,visit,shader,vector,api,pool}=contextScene();
    const buffer=pool('Get','Override');
    const matrix=name=>shader('GetGlobalMatrix',name);
    visit(send=>{
        send('SetupCameraProperties',n.components.Camera);
        const v=api('Matrix4x4','Translate',null,M.v(3,10,8));
        const p=api('Matrix4x4','Perspective',null,45,1.5,.5,53);
        api(R+'CommandBuffer','SetViewProjectionMatrices',buffer,v,p);
        send('ExecuteCommandBuffer',buffer);
        api(R+'CommandBuffer','Clear',buffer);
        send('Submit');
        assert.equal(matrix('unity_MatrixV').m23,8);
        assert.equal(matrix('unity_MatrixInvV').m23,-8);
        assert.equal(matrix('unity_MatrixVP').m33,-8);
        assert.equal(matrix('unity_WorldToCamera').m23,3);
        assert.deepEqual([...vector('_WorldSpaceCameraPos')],[1,2,-3,0]);
        api(R+'CommandBuffer','SetGlobalMatrix',buffer,'unity_MatrixV',api('Matrix4x4','get_identity',null));
        send('ExecuteCommandBuffer',buffer);
        send('Submit');
        assert.equal(matrix('unity_MatrixV').m23,0);
        assert.equal(matrix('unity_MatrixInvV').m23,-8);
        send('SetupCameraProperties',inset.components.Camera);
        send('Submit');
        assert.equal(matrix('unity_MatrixV').m23,20);
    });
    pool('Release',buffer);
});
