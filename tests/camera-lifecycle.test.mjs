import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const M=polyMath();
const near=(a,b,t=.00001)=>assert.ok(Math.abs(a-b)<t,a+' expected '+b);
const vector=(a,b)=>{for(const k of ['x','y','z'])near(a[k],b[k])};
const material={color:[1,1,1,1],shader:0};
function fixture(extra={}){
    const initial={camera:1,index:0,name:'Studio',path:'Assets/Studio.unity',aspect:1.5,fov:60};
    const s=polyScene({...initial,v:1,scenes:[initial],types:{},targets:{linear:true,z:-.5,w:.5,textureY:-1},
        sorting:[[0,'Default',0]],host:{quality:{names:['High'],index:0,levels:[{}]}},
        commands:true,viewHistory:true,renderHooks:true,nodes:[
            {id:1,camera:true,tag:'MainCamera',p:[0,0,-10]},
            {id:2,camera:true,p:[1,2,-3],s:[2,3,4],projection:{enabled:false}},
            {id:3,name:'Mount',p:[-3,1,2],s:[.6,.8,.4],q:[0,.130526192,0,.99144486]},
            {id:4,parent:3,camera:true,projection:{enabled:false}},
            {id:5,name:'East',kind:'MeshRenderer',layer:7,p:[1,0,3],parts:[{...material}]},
            {id:6,name:'West',kind:'MeshRenderer',layer:7,p:[-1,0,5],parts:[{...material}]}
        ],...extra},[]);
    const run=(i,name,...args)=>s.call('Camera',name,s.map[i].components.Camera,args);
    const view=(...args)=>run(2,...args),scope=(...args)=>run(4,...args);
    const tex=()=>s.call('RenderTexture','.ctor',null,[320,180,24,0]);
    return {s,run,view,scope,tex};
}

test('CopyFrom maps world pose and local scale without changing camera parent or enabled state',()=>{
    const {s,view,scope}=fixture();
    s.map[2].q=M.euler(M.v(9,20,7));
    const distances=Array(32).fill(0);
    distances[7]=7.25;
    view('set_layerCullDistances',distances);
    view('set_layerCullSpherical',1);
    view('set_stereoSeparation',.045);
    view('set_cameraType',16);
    view('set_allowHDR',0);
    view('set_depthTextureMode',2);
    view('set_transparencySortAxis',M.v(0,2,-1));
    scope('CopyFrom',s.map[2].components.Camera);
    assert.equal(s.map[4].parent,3);
    vector(s.world(s.map[4]).p,s.world(s.map[2]).p);
    vector(M.rotate(s.world(s.map[4]).q,M.v(0,0,1)),M.rotate(s.world(s.map[2]).q,M.v(0,0,1)));
    vector(s.map[4].s,s.map[2].s);
    vector(scope('get_transparencySortAxis'),M.unit(M.v(0,2,-1)));
    scope('Reset');
    assert.equal(scope('get_targetTexture'),null);
    assert.equal(scope('get_cameraType'),16);
    near(scope('get_stereoSeparation'),.045);
    assert.equal(scope('get_allowHDR'),1);
    assert.equal(scope('get_depthTextureMode'),2);
    near(scope('get_layerCullDistances')[7],7.25);
    assert.equal(scope('get_layerCullSpherical'),1);
    assert.equal(view('get_allowHDR'),0);
});

test('render buffer routing changes the viewport and draw target independently of targetTexture',()=>{
    const {s,view,tex}=fixture(),a=tex(),b=tex();
    const color=t=>s.call('RenderTexture','get_colorBuffer',t,[]);
    const depth=t=>s.call('RenderTexture','get_depthBuffer',t,[]);
    view('SetTargetBuffers',color(a),depth(a));
    assert.equal(view('get_targetTexture'),null);
    near(view('get_pixelWidth'),320);
    near(view('get_pixelHeight'),180);
    assert.equal(s.map[2].projection.target,a.id);
    assert.throws(()=>view('SetTargetBuffers',[color(a),color(b)],depth(a)),/one color/);
    assert.throws(()=>view('SetTargetBuffers',color(a),depth(b)),/same Lens/);
    assert.throws(()=>view('SetTargetBuffers',depth(a),color(a)),/color buffer/);
    assert.equal(s.map[2].projection.target,a.id);
    view('SetTargetBuffers',[color(b)],depth(b));
    view('Render');
    assert.equal(s.targets.passes()[0].info.target,b.id);
    view('set_targetTexture',a);
    assert.equal(view('get_targetTexture'),a);
});

test('camera scene filters affect submission and do not move renderers between loaded scenes',()=>{
    const {s,view,tex}=fixture();
    const manager=(name,...p)=>s.call('SceneManagement.SceneManager',name,null,p);
    const room=manager('CreateScene','Room',{localPhysicsMode:0});
    const node=s.map[6];
    manager('MoveGameObjectToScene',node.components.GameObject,room);
    const device=tex();
    view('set_targetTexture',device);
    const capture=()=>{
        view('Render');
        const shot=s.targets.passes().find(item=>item.info.target===device.id);
        return Array.from(shot.info.captured.parts,t=>t.name).sort();
    };
    assert.deepEqual(capture(),['East','West']);
    view('set_scene',room);
    assert.equal(view('get_scene').handle,room.handle);
    assert.deepEqual(capture(),['West']);
    view('set_scene',manager('GetActiveScene'));
    assert.deepEqual(capture(),['East']);
    view('set_scene',s.scenes.invalid());
    assert.deepEqual(capture(),['East','West']);
    assert.equal(s.scenes.of(node),room);
});

test('a camera restores global transparency order without affecting the sort axis of a second camera',()=>{
    const {s,run,view}=fixture();
    const global=(name,...args)=>s.call('Rendering.GraphicsSettings',name,null,args);
    const local=(name,...args)=>run(1,name,...args);
    const axis=M.v(1,0,0);
    global('set_transparencySortAxis',axis);
    global('set_transparencySortMode',3);
    assert.equal(global('get_transparencySortMode'),3);
    vector(global('get_transparencySortAxis'),axis);
    view('set_transparencySortAxis',M.v(0,1,0));
    local('set_transparencySortMode',3);
    local('set_transparencySortAxis',M.v(-1,0,0));
    s.sorting.update();
    const first=s.map[5].drawOrder-s.map[6].drawOrder;
    local('ResetTransparencySortSettings');
    s.sorting.update();
    assert.ok(first*(s.map[5].drawOrder-s.map[6].drawOrder)<0);
    vector(view('get_transparencySortAxis'),M.v(0,1,0));
});

test('manual renders update motion without publishing an automatic camera projection',()=>{
    const {s,view,tex}=fixture();
    view('set_targetTexture',tex());
    s.tick(1/20);
    view('Render');
    vector(view('get_velocity'),M.v());
    s.map[2].p.x+=1;
    s.tick(1/20);s.tick(1/20);
    vector(view('get_velocity'),M.v());
    view('Render');
    vector(view('get_velocity'),M.v(20,0,0));
    const m=view('get_previousViewProjectionMatrix');
    for(let i=0;i<4;i++)for(let j=0;j<4;j++)near(m['m'+i+j],0);
});

test('automatic camera projection follows the last draw and reseeds when reactivated',()=>{
    const {s,view,tex}=fixture(),n=s.map[2];
    const enable=value=>s.call('Behaviour','set_enabled',n.components.Camera,[value]);
    const expectView=()=>{
        const gpu=s.targets.gpu(view('get_projectionMatrix'),true);
        return s.call('Matrix4x4','op_Multiply',null,[gpu,view('get_worldToCameraMatrix')]);
    };
    const match=expected=>{
        const m=view('get_previousViewProjectionMatrix');
        for(let i=0;i<4;i++)for(let j=0;j<4;j++)near(m['m'+i+j],expected['m'+i+j]);
        m.m00=100;
        near(view('get_previousViewProjectionMatrix').m00,expected.m00);
    };
    view('set_targetTexture',tex());
    enable(1);
    match(expectView());
    s.tick(1/20);
    for(let i=0;i<4;i++){
        const prior=expectView();
        n.p.x+=1;
        view('set_fieldOfView',60+i);
        match(prior);
        s.tick(1/20);
        match(expectView());
        vector(view('get_velocity'),M.v(20,0,0));
    }
    const prior=expectView();
    enable(0);
    n.p.x+=2;
    s.tick(1/20);s.tick(1/20);
    view('Render');
    match(prior);
    vector(view('get_velocity'),M.v(40,0,0));
    n.p.x+=4;
    enable(1);
    match(expectView());
    vector(view('get_velocity'),M.v());
    s.tick(1/20);
    vector(view('get_velocity'),M.v());
    s.enable(n,false);
    n.p.x+=3;
    s.enable(n,true);
    match(expectView());
    vector(view('get_velocity'),M.v());
});

test('nested render requests set per-camera flags and restore the target on callback failure',()=>{
    const {s,view,scope,tex}=fixture({urp:true});
    const previous=tex(),next=tex();
    view('set_targetTexture',previous);
    const flags=[];
    const frame=s.commands.frame;
    s.commands.frame=(cameras,draw)=>{
        assert.equal(cameras[0],s.map[2]);
        flags.push([view('get_isProcessingRenderRequest'),scope('get_isProcessingRenderRequest')]);
        assert.equal(view('get_targetTexture'),next);
        throw Error('listener error');
    };
    const request={$type:'Rendering.RenderPipeline+StandardRequest',destination:next,face:-1};
    try{assert.throws(()=>view('SubmitRenderRequest',request),/listener error/)}
    finally{s.commands.frame=frame}
    assert.deepEqual(flags,[[1,0]]);
    assert.equal(view('get_isProcessingRenderRequest'),0);
    assert.equal(view('get_targetTexture'),previous);
});

test('a reflection flips faces once, including when a camera restores GL state after submission',()=>{
    const {s,view,tex}=fixture();
    const gl=b=>s.call('GL','set_invertCulling',null,[b]);
    const reflect=view('get_worldToCameraMatrix');
    for(let j=0;j<4;j++)reflect['m1'+j]*=-1;
    const projection=view('get_projectionMatrix');
    const mirrored={...projection,m00:-projection.m00};
    const submitted=[];
    function draw(flag,expected){
        const output=tex();
        view('set_targetTexture',output);
        gl(flag);
        view('Render');
        gl(false);
        submitted.push([output.id,expected]);
    }
    draw(false,false);
    draw(true,true);
    view('set_worldToCameraMatrix',reflect);
    draw(false,true);
    draw(true,false);
    view('set_projectionMatrix',mirrored);
    draw(false,false);
    draw(true,true);
    const passes=s.targets.passes();
    for(const [id,reverse] of submitted){
        const shot=passes.find(p=>p.info.target===id).info.captured;
        assert.equal(shot.reverse,reverse);
        assert.ok(shot.parts.length>0);
        for(const part of shot.parts)assert.equal(part.captured.reverse,reverse);
    }
    assert.equal(s.call('GL','get_invertCulling',null,[]),0);
});

test('SetInvertCulling is scoped to a command stream and individual draws retain their winding',()=>{
    const {s}=fixture();
    const renderer=s.component(s.map[5],'Renderer');
    const material=s.visual.getMaterial(s.map[5].parts[0],false);
    const buffer=s.call('Rendering.CommandBuffer','.ctor',null,[]);
    const record=(op,...args)=>s.call('Rendering.CommandBuffer',op,buffer,args);
    const submit=()=>record('DrawRenderer',renderer,material,0,0);
    submit();
    record('SetInvertCulling',true);submit();submit();
    record('SetInvertCulling',false);submit();
    assert.equal(s.commands.draws.length,0);
    s.commands.execute(buffer,s.map[1]);
    assert.deepEqual(Array.from(s.commands.draws,x=>x.reverseFaces),[false,true,true,false]);
    s.call('GL','set_invertCulling',null,[true]);
    s.commands.execute(buffer,s.map[1]);
    assert.deepEqual(Array.from(s.commands.draws.slice(4),x=>x.reverseFaces),[true,true,true,false]);
    assert.equal(s.call('GL','get_invertCulling',null,[]),1);
    s.call('GL','set_invertCulling',null,[false]);
    s.commands.begin();
    record('Clear');submit();
    s.commands.execute(buffer,s.map[1]);
    assert.deepEqual(Array.from(s.commands.draws,x=>x.reverseFaces),[false]);
});
