import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play,polyMath,polyScene,polyClipMesh} from '../tools/runtime.mjs';

const M=polyMath();
const close=(a,b,epsilon=.00001)=>assert.ok(Math.abs(a-b)<=epsilon,a+' expected '+b);
const xyz=(a,b,e)=>{for(const k of ['x','y','z'])close(a[k],b[k],e)};
const data=file=>readFileSync(file,'utf8');
for(const [slug,count] of [['optics',3249],['targets',601],['commands',76],['paletteinfo',210],['pipeline',15]]){
    test(slug+' emitted C# repeats '+count+' Unity values at 24, 60 and 90 Hz',()=>{
        const ref=JSON.parse(data('Validation/Fixtures/'+slug+'/reference.json'));
        assert.equal(ref.length,count);
        const file=slug==='paletteinfo'?'PaletteInfo':slug[0].toUpperCase()+slug.slice(1);
        const src=data('Validation/Interop/'+file+'Trace.js');
        for(const rate of [24,60,90]){
            const {state,tick}=play('../Validation/Fixtures/'+slug);
            const output=[];
            const before=runInNewContext(src+'\npolyExtension.beforeTick',{[slug+'Reference']:ref,print:s=>output.push(s)});
            for(let i=0;i<5;i++){before(state);tick(1,1/rate)}
            assert.equal(output.length,1);
            assert.match(output[0],/ PASS$/);
            assert.equal(state.targets?.allocated??0,0);
            assert.equal(state.targets?.active??null,null);
        }
    });
}

function setup(adapter={}){
    const s=polyScene({v:1,camera:1,types:{},targets:{linear:true},hasDisplay:true,aspect:1.6,commands:true,
        nodes:[{id:1,tag:'MainCamera',camera:true,p:[2,1,-3]},
        {id:2,camera:true,projection:{depth:3,enabled:false}},{id:3,camera:true,projection:{depth:-10}}]},[],adapter);
    const c=s.map[1].components.Camera,aux=s.map[2].components.Camera;
    const call=(type,x)=>(name,...args)=>s.call(type,name,x,args);
    const cam=call('Camera',c),other=call('Camera',aux);
    const rt=(op,x,...a)=>op==='Release'||op==='Create'?call('RenderTexture',x)(op):
        call('RenderTexture',null)(op,x,...a);
    const target=(w=128,h=96)=>rt('.ctor',w,h,0,0);
    return {s,c,aux,call,cam,other,rt,target};
}

test('Camera lists exclude inactive components, preserve depth order and support preallocated storage',()=>{
    const {s,cam,other,c,aux}=setup();
    assert.equal(cam('get_main'),c);
    assert.equal(cam('get_allCamerasCount'),2);
    assert.deepEqual(Array.from(cam('get_allCameras'),n=>n.$node.id),[3,1]);
    s.call('Behaviour','set_enabled',aux,[1]);
    other('set_depth',-21);
    const out=new Array(4);
    assert.equal(cam('GetAllCameras',out),3);
    assert.deepEqual(out.slice(0,3).map(t=>t.$node.id),[2,3,1]);
    assert.throws(()=>cam('GetAllCameras',[]),/too short/);
    s.enable(s.map[1],false);
    assert.equal(cam('get_main'),null);
    s.map[3].tag='MainCamera';
    assert.equal(cam('get_main'),s.map[3].components.Camera);
    cam('SetupCurrent',aux);assert.equal(cam('get_current'),aux);
    cam('SetupCurrent',null);assert.equal(cam('get_current'),null);
});

test('Off-axis and reflected camera windows agree with the original projection at all four corners',()=>{
    const {s,cam,c}=setup();
    const matrix=(name,...args)=>s.call('Matrix4x4',name,null,args);
    for(const ortho of [false,true])for(const flip of [false,true]){
        cam('set_orthographic',ortho);
        const p=matrix(ortho?'Ortho':'Frustum',-.43,.27,-.32,.47,.22,21);
        cam('set_projectionMatrix',p);
        const l=c.$node.projection;
        const out=s.cameras.output(l,{flip});
        assert.ok(out.adjusted);
        for(const u of [0,1])for(const t of [0,1]){
            const world=cam('ViewportToWorldPoint',M.v(u,t,2));
            const local=M.sub(world,s.world(c.$node).p);
            const y=ortho?out.size/2:Math.tan(out.fov/2)*local.z;
            close(.5+(flip?-1:1)*local.x/(2*y*out.aspect),out.x+(u-.5)*out.u);
            close(.5+local.y/(2*y),out.y+(t-.5)*out.t);
            xyz(cam('WorldToViewportPoint',world),M.v(u,t,2));
        }
    }
});

test('Camera copies own their settings and returned value types never edit the source',()=>{
    const {other,cam,c,target}=setup();
    const rt=target();cam('set_targetTexture',rt);
    cam('set_rect',{x:.1,y:.1,width:.8,height:.8});cam('set_aspect',2);
    const distances=Array.from({length:32},(_,i)=>i);
    cam('set_layerCullDistances',distances);distances[2]=80;
    other('CopyFrom',c);
    other('set_rect',{x:0,y:0,width:1,height:1});
    other('get_layerCullDistances')[2]=100;
    assert.equal(cam('get_layerCullDistances')[2],2);
    assert.equal(other('get_layerCullDistances')[2],2);
    assert.throws(()=>cam('set_layerCullDistances',[]),/layer/);
    close(cam('get_rect').width,.8);close(other('get_aspect'),2);
    assert.equal(other('get_targetTexture'),rt);
    other('ResetAspect');close(other('get_aspect'),4/3);
    const projection=other('get_projectionMatrix');
    other('set_projectionMatrix',projection);projection.m00=-19;
    assert.ok(other('get_projectionMatrix').m00>0);
});

test('Render snapshots the target and camera pose before the script restores them',()=>{
    const {s,aux,other,target}=setup();
    const t=target();
    other('set_targetTexture',t);other('set_cullingMask',8);
    other('set_worldToCameraMatrix',s.call('Matrix4x4','get_identity',null,[]));
    other('Render');
    other('set_targetTexture',null);other('ResetWorldToCameraMatrix');
    other('set_cullingMask',-1);s.move(aux.$node,M.v(0,9,2));
    const runs=s.targets.passes();
    assert.equal(runs.length,1);
    assert.equal(runs[0].info.mask,8);
    assert.equal(runs[0].pose.flip,true);
    assert.equal(runs[0].info.target,t.id);xyz(runs[0].pose.p,M.v());
    assert.ok(t.created);
    assert.equal(s.targets.passes().length,0);
    assert.throws(()=>other('Render'),/explicit target/);
});

test('Mesh clipping interpolates depth and UVs while leaving source geometry intact',()=>{
    const source={vertices:[-1,-1,-1,0,0,1,0,0, 1,-1,1,0,0,1,1,0, 1,1,1,0,0,1,1,1],indices:[0,1,2]};
    const original=structuredClone(source);
    const clipped=polyClipMesh(source,[0,0,1,0],true);
    assert.deepEqual(source,original);
    assert.equal(clipped.indices.length,6);
    let cuts=0;
    for(let j=0;j<clipped.vertices.length;j+=8){
        assert(clipped.vertices[j+2]>=0);
        if(!clipped.vertices[j+2]){cuts++;close(clipped.vertices[j+6],.5)}
    }
    assert.equal(cuts,2);assert.equal(polyClipMesh(source,[0,0,1,-2],true),null);
});

test('Array, list, offset and recorded instance batches retire without entering the object list',()=>{
    const trace=data('Validation/Interop/BatchTrace.js');
    for(const rate of [24,60,90]){
        const {state:s,tick}=play('../Validation/Fixtures/batch');
        const output=[];
        const before=runInNewContext(trace+'\npolyExtension.beforeTick',{print:s=>output.push(s)});
        const live=s.nodes.length;
        for(let f=0;f<70;f++){
            before(s);tick(1,1/rate);
            if(f>=1&&f<18){
                const draws=s.commands.draws;
                assert.equal(draws.length,10);
                assert.deepEqual(Array.from(draws,d=>Math.round(d.p.x)),[-2,-1,0,1,2,-2,-1,0,1,2]);
                assert.deepEqual(Array.from(draws,d=>Math.round(d.p.y)),[1,1,1,1,1,-1,-1,-1,-1,-1]);
            }
        }
        assert.equal(s.nodes.length,live);
        assert.equal(s.commands.draws.length,0);
        assert.equal(s.find('Probe').scripts[0].paint.users.size,0);
        assert.match(output.join(''),/ten draws and removal PASS/);
    }
});

test('The instancing limit belongs to one command across batches, cameras and renderer lists',()=>{
    const app=play('../Validation/Fixtures/batch'),s=app.state,live=s.nodes.length;
    const p=s.find('Probe').scripts[0];
    app.tick();
    s.commands.begin();
    const matrices=Array.from({length:1024},(_,i)=>p.instances[i%2]);
    const draw=(count,camera)=>s.call('Graphics','DrawMeshInstanced',null,
        [p.mesh,0,p.paint,matrices,count,null,0,false,0,camera]);
    draw(1023,p.panel);
    draw(1023,null);
    const draws=s.commands.draws;
    assert.equal(draws.length,2046);
    assert.equal(p.paint.users.size,2046);
    assert.equal(draws[1022].onlyCamera,p.panel.$node);
    assert.equal(draws[1023].onlyCamera,null);
    assert.equal(draws[1023].p.x,0);
    assert.equal(draws[1024].p.x,1);
    assert.notEqual(draws[1024],draws[1]);
    assert.throws(()=>draw(1024,null),/Invalid instance count/);
    assert.equal(draws.length,2046);
    s.commands.immediate({camera:p.panel.$node},'DrawRenderer',[p.model,p.paint,0,0]);
    assert.equal(draws.length,2047);
    assert.equal(s.nodes.length,live);
    s.commands.begin();
    assert.equal(p.paint.users.size,0);
    draw(1,null);
    s.commands.begin();
    assert.equal(draws.length,0);
    assert.equal(p.paint.users.size,0);
});

test('Explicit surfaces reserve pixels once and refuse oversubscription, invalid shapes and stale temporary handles',()=>{
    const {s,rt,target,call}=setup();
    const tiles=Array.from({length:4},()=>target(1024,1024));
    for(const t of tiles){
        assert.equal(rt('Create',t),1);assert.equal(rt('Create',t),1);
    }
    assert.equal(s.targets.allocated,4194304);
    const extra=target(1,1);
    assert.throws(()=>rt('Create',extra),/budget/);
    assert.ok(!extra.created);
    rt('Release',tiles[0]);rt('Release',tiles[0]);
    assert.equal(s.targets.allocated,3145728);
    assert.throws(()=>call('Texture',tiles[1])('set_width',64),/elease/);
    call('Texture',tiles[0])('set_width',64);
    rt('Create',tiles[0]);assert.equal(s.targets.allocated,3145728+65536);
    for(const t of tiles)rt('Release',t);
    const temp=rt('GetTemporary',16,32);
    rt('set_active',temp);assert.equal(rt('get_active'),temp);
    rt('ReleaseTemporary',temp);
    assert.equal(rt('get_active'),null);
    assert.equal(s.doc.textureInfo[temp.id],undefined);
    assert.equal(s.targets.allocated,0);
    assert.throws(()=>rt('Create',temp),/live/);
    assert.throws(()=>rt('ReleaseTemporary',extra),/temporary/);
    assert.throws(()=>rt('Create',target(0,20)),/dimensions/);
});

test('Command buffers snapshot values and restore the render target on success and exceptions',()=>{
    const {s,call,rt,cam,target}=setup();
    const acquire=call('Rendering.CommandBufferPool',null),graphics=call('Graphics',null);
    const buffer=acquire('Get','Work'),queue=call('Rendering.CommandBuffer',buffer);
    const current=target(),other=target(12,12);
    rt('set_active',current);
    const input=M.q(.11,.5,.66,1);
    queue('SetGlobalVector','_Sky',input);
    queue('SetRenderTarget',other);
    queue('ClearRenderTarget',true,true,M.color(1,0,1,1));
    input.y=77;
    graphics('ExecuteCommandBuffer',buffer);
    close(call('Shader',null)('GetGlobalVector','_Sky').y,.5);
    assert.equal(rt('get_active'),current);
    assert.deepEqual(Array.from(other.cpu.slice(0,4)),[255,0,255,255]);
    queue('Clear');
    queue('GetTemporaryRT','_A',16,16);
    queue('SetRenderTarget',other);
    queue('Blit',other,other);
    assert.throws(()=>graphics('ExecuteCommandBuffer',buffer),/separate/);
    assert.equal(s.targets.allocated,current.width*current.height+144);
    assert.equal(rt('get_active'),current);
    assert.equal(call('Shader',null)('GetGlobalTexture','_A'),null);
    queue('Clear');
    cam('AddCommandBuffer',10,buffer);
    assert.throws(()=>acquire('Release',buffer),/Remove/);
    cam('RemoveAllCommandBuffers');
    acquire('Release',buffer);
    assert.throws(()=>graphics('ExecuteCommandBuffer',buffer),/released/);
    assert.throws(()=>acquire('Release',buffer),/released/);
    const recycled=acquire('Get');
    assert.equal(recycled.name,'');
    assert.equal(recycled.records.length,0);
    acquire('Release',recycled);
    rt('Release',current);rt('Release',other);
});

test('Readback accepts completed game renders only and never requests panel or oversized pixels',()=>{
    const asked=[];
    const {call,target,rt}=setup({readTexture(t){asked.push(t.id);return null}});
    const copy=call('Graphics',null),from=target(),to=target(),big=target(1600,900);
    assert.throws(()=>copy('Blit',from,to),/drawn/);
    assert.throws(()=>copy('Blit',{...from,created:true,panel:true},to),/explicit/);
    rt('Create',big);
    assert.throws(()=>copy('Blit',big,to),/1024/);
    assert.deepEqual(asked,[]);
    rt('Create',from);
    assert.throws(()=>copy('Blit',from,to),/next frame/);
    assert.deepEqual(asked,[from.id]);
    rt('Release',big);rt('Release',from);
});

test('a camera projection override never changes the display or a sibling camera viewport',()=>{
    const s=polyScene({v:1,types:{},camera:1,display:true,aspect:1.6,viewportWidth:1280,ortho:1,
        nodes:[{id:1,tag:'MainCamera',camera:true},{id:2,camera:true}]},[]);
    const cam=(i,name,...args)=>s.call('Camera',name,s.map[i].components.Camera,args);
    for(const ratio of [1.4,.9,2.5]){
        cam(1,'set_aspect',ratio);
        cam(1,'set_rect',{x:.125,y:.25,width:.75,height:.5});
        s.tick(1/60);
        close(cam(1,'get_aspect'),ratio);
        assert.equal(s.call('Screen','get_height',null,[]),800);
        assert.equal(cam(2,'get_pixelHeight'),800);
        const rect=cam(1,'get_pixelRect');
        close(rect.x,160);close(rect.y,200);close(rect.width,960);close(rect.height,400);
        cam(1,'set_pixelRect',{x:0,y:0,width:1280,height:800});
        s.tick(1/60);
        close(cam(1,'get_rect').height,1);
    }
});

test('DrawRenderer reuses only matching world poses and snapshots each command independently',()=>{
    const app=play('../Validation/Fixtures/batch'),s=app.state;
    const p=s.find('Probe').scripts[0],n=p.model.$node,host=s.find('Probe');
    const M=polyMath();
    app.tick();
    s.commands.begin();
    assert.notEqual(n,host);
    n.parent=host.id;
    n.s=M.v(.87,1.31,1.19);
    n.q=M.euler(20,43,-7);
    host.s=M.v(-1.5,.7,2.84);
    host.q=M.euler(0,41,19);
    const emit=()=>{
        const m=s.call('Transform','get_localToWorldMatrix',n.components.Transform,[]);
        const get=op=>s.values.call('Matrix4x4',op,m,[]);
        s.commands.immediate({camera:p.panel.$node},'DrawRenderer',[p.model,p.paint,0,0]);
        const draw=s.commands.draws.at(-1);
        assert.deepEqual(draw.p,get('GetPosition'));
        assert.deepEqual(draw.q,get('get_rotation'));
        assert.deepEqual(draw.s,get('get_lossyScale'));
        return draw;
    };
    const first=emit(),same=emit();
    for(const key of ['p','q','s']){
        assert.deepEqual(first[key],same[key]);
        assert.notEqual(first[key],same[key]);
    }
    const before=first.p.x;
    first.p.x+=300;
    assert.equal(emit().p.x,before);
    host.p.x+=4.5;
    const changed=emit();
    assert.notEqual(changed.p.x,before);
    assert.equal(same.p.x,before);
    host.s.y=0;
    emit();
});

test('Light passes respect point faces, cascades, spot masks, disabled lights and cameras on the same transform',()=>{
    const s=polyScene({v:1,camera:1,types:{},targets:{linear:true},hasDisplay:true,commands:true,
        shadowCascades:4,nodes:[{id:1,camera:true,light:{type:'Point',shadows:2}}]},[]);
    const n=s.map[1],lamp=n.components.Light,c=n.components.Camera;
    const cmd=(x,k,...args)=>s.call('Rendering.CommandBuffer',k,x,args);
    const light=(k,...args)=>s.call('Light',k,lamp,args);
    const camera=(k,...args)=>s.call('Camera',k,c,args);
    const log=[],set=s.visual.shaderValue;
    s.visual.shaderValue=(op,name,v)=>{if(name==='_Step')log.push(v);return set(op,name,v)};
    const make=number=>{
        const b=cmd(null,'.ctor');
        cmd(b,'SetGlobalFloat','_Step',number);
        return b;
    };
    const stamp=make(9);
    camera('AddCommandBuffer',6,stamp);
    for(const k of [0,1,2,3])light('AddCommandBuffer',k,make(k));
    light('AddCommandBuffer',4,make(4),1|16|64|512);
    light('AddCommandBufferAsync',5,make(5),32|64|128|1024,1);
    assert.equal(light('get_commandBufferCount'),6);
    assert.equal(camera('get_commandBufferCount'),1);
    const render=()=>{
        s.commands.runEvent(n,false);
        s.commands.runEvent(n,true);
        return log.splice(0);
    };
    assert.deepEqual(render(),[0,4,4,5,1,9]);
    light('set_type',1);
    assert.deepEqual(render(),[0,4,5,5,4,1,2,3,9]);
    light('set_type',0);
    assert.deepEqual(render(),[0,5,1,9]);
    light('set_cullingMask',0);
    assert.deepEqual(render(),[9]);
    light('set_cullingMask',-1);
    s.call('Behaviour','set_enabled',lamp,[0]);
    assert.deepEqual(render(),[9]);
    s.call('Behaviour','set_enabled',lamp,[1]);
    s.doc.pipelineShadows=true;
    assert.deepEqual(render(),[9]);
    s.doc.pipelineShadows=false;
    for(const [owner,event] of [[camera,6],[light,5]]){
        const alias=owner('GetCommandBuffers',event)[0];
        const again=owner('GetCommandBuffers',event)[0];
        assert.notEqual(alias,again);
        assert.notEqual(alias,stamp);
        cmd(alias,'set_name','Event '+event);
        assert.equal(cmd(again,'get_name'),'Event '+event);
        if(owner===camera)assert.equal(cmd(stamp,'get_name'),'Event 6');
    }
    const post=light('GetCommandBuffers',5)[0];
    light('RemoveCommandBuffer',5,post);
    assert.deepEqual(render(),[0,1,9]);
    light('RemoveAllCommandBuffers');
    assert.deepEqual(render(),[9]);
    cmd(stamp,'Release');
    assert.equal(camera('get_commandBufferCount'),0);
});
test('Async compute dispatch serializes producer and consumer, validates buffer contents, and clears pooled flags',()=>{
    const {s,call,cam,c}=setup(),pool=call('Rendering.CommandBufferPool',null);
    const buffer=pool('Get','Queued'),draw=call('Rendering.CommandBuffer',buffer);
    const graphics=call('Graphics',null);
    const score=()=>call('Shader',null)('GetGlobalFloat','_Score');
    draw('SetExecutionFlags',2);
    draw('SetGlobalFloat','_Score',23);
    assert.throws(()=>draw('SetExecutionFlags',0),/empty/);
    assert.throws(()=>draw('SetViewport',{}),/Async compute/);
    graphics('ExecuteCommandBufferAsync',buffer,2);
    assert.equal(score(),23);
    draw('Clear');
    draw('SetGlobalFloat','_Score',41);
    cam('AddCommandBufferAsync',20,buffer,0);
    assert.throws(()=>pool('Release',buffer),/Remove/);
    s.commands.runEvent(c.$node,false);
    assert.equal(score(),23);
    s.commands.runEvent(c.$node,true);
    assert.equal(score(),41);
    cam('RemoveCommandBuffers',20);
    draw('Clear');
    draw('SetGlobalFloat','_Score',77);
    s.commands.frame([c.$node],()=>call('Rendering.ScriptableRenderContext',s.commands.context)('ExecuteCommandBufferAsync',buffer,0));
    assert.equal(score(),77);
    draw('SetViewport',{});
    assert.throws(()=>graphics('ExecuteCommandBufferAsync',buffer,1),/Async compute/);
    draw('Clear');
    draw('SetExecutionFlags',2);
    pool('Release',buffer);
    assert.ok(pool('Get')===buffer);
    draw('SetViewport',{});
    pool('Release',buffer);
});

test('light validation commits related scalar fields only at a validating write',()=>{
    const s=polyScene({v:1,types:{},nodes:[{id:1,light:{type:'Spot',range:2}}]},[]);
    const lamp=s.map[1].components.Light;
    const set=(name,v)=>s.call('Light','set_'+name,lamp,[v]);
    const get=name=>s.call('Light','get_'+name,lamp,[]);
    const fields=['luxAtDistance','bounceIntensity','shadowNormalBias','shadowBias','shadowNearPlane'];
    set('range',2);
    for(const k of fields)set(k,-2);
    set('type',1);
    assert.deepEqual(fields.map(get),[-2,-2,-2,-2,-2]);
    set('spotAngle',8);
    assert.deepEqual(fields.map(get),[0,0,0,0,Math.fround(.02)]);
    set('shadowNearPlane',123);
    assert.equal(get('shadowNearPlane'),123);
    set('innerSpotAngle',45);
    assert.equal(get('shadowNearPlane'),10);
    assert.equal(get('innerSpotAngle'),8);
    set('range',300);set('shadowNearPlane',-1);
    set('spotAngle',240);
    assert.equal(get('spotAngle'),179);
    assert.equal(get('shadowNearPlane'),Math.fround(.1));
});
