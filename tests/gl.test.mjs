import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const M=polyMath(),near=(x,y,t=.0004)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<t,x+' vs '+y);
function fixture(){
    const camera={id:1,camera:true,tag:'MainCamera',p:[0,0,-10],projection:{near:.3,far:100}};
    const s=polyScene({v:1,aspect:1.5,camera:1,viewportWidth:600,types:{},commands:true,renderHooks:true,immediateGL:true,
        targets:{},hasDisplay:true,mutableMeshes:[],nodes:[camera,{id:2,p:[0,0,-3],camera:true,projection:{enabled:false}}]},[]);
    const api=(type,k,t,...args)=>s.call(type,k,t,args);
    const gl=(k,...args)=>api('GL',k,null,...args);
    const mat=(k,...args)=>api('Matrix4x4',k,null,...args);
    const shader=api('Shader','Find',null,'Hidden/Internal-Colored');
    assert.ok(shader);
    const material=api('Material','.ctor',null,shader);
    const use=(k,...args)=>api('Material',k,material,...args);
    assert.ok(use('SetPass',0));
    const cameraCall=(id,k,...args)=>api('Camera',k,s.map[id].components.Camera,...args);
    const screen=(p,id=1)=>cameraCall(id,'WorldToScreenPoint',p);
    const draw=()=>s.commands.draws.at(-1);
    const mesh=()=>draw().drawMesh.mesh;
    const quad=(x,y,r,t)=>{
        gl('Begin',7);
        for(const [a,b] of [[x,y],[x,t],[r,t],[r,y]])gl('Vertex3',a,b,0);
        gl('End');
    };
    return {s,api,gl,mat,screen,cameraCall,material,use,draw,mesh,quad};
}

test('GL matrices and viewports submit in pixel coordinates with snapshot colors and UV streams',()=>{
    const {s,gl,mat,use,screen,draw,mesh,quad}=fixture();
    const before=gl('get_modelview');
    near(before.m23,-10);
    gl('PushMatrix');gl('LoadOrtho');
    near(gl('get_modelview').m23,0);
    gl('MultMatrix',mat('Translate',M.v(.125,.25,0)));
    gl('Begin',4);
    gl('TexCoord3',.1,.2,.3);gl('MultiTexCoord2',1,.4,.5);
    const ink=M.color(.9,.2,.1,.7);
    gl('Color',ink);ink.r=.25;
    gl('Vertex',M.v(0,0,0));
    gl('Color',ink);gl('TexCoord2',.15,.22);gl('Vertex3',0,.5,0);
    gl('MultiTexCoord',1,M.v(.6,.7,.8));gl('Vertex3',.5,.5,0);
    gl('End');gl('PopMatrix');
    const m=mesh();
    assert.equal(m.vertexCount,3);
    near(screen(m.vertices[0]).x,75,.01);near(screen(m.vertices[0]).y,100,.01);
    near(screen(m.vertices[2]).x,375,.01);near(screen(m.vertices[2]).y,300,.01);
    near(m.colors[0].r,.9);near(m.colors[1].r,.25);
    near(m.uv[0].z,.3);near(m.uv2[0].x,.4);near(m.uv2[1].x,.15);near(m.uv2[2].z,.8);
    near(gl('get_modelview').m23,-10);
    const first=draw();
    assert.ok(first.onlyCamera===s.map[1]);
    const [work]=s.meshes.draws(first);
    const upload=s.meshes.interleaved(work);
    assert.equal(upload.length,36);
    near(upload[8],.9);
    gl('Viewport',{x:40,y:20,width:160,height:90});
    gl('LoadPixelMatrix');quad(5,7,130,80);
    const vertices=mesh().vertices;
    near(screen(vertices[0]).x,45,.01);near(screen(vertices[0]).y,27,.01);
    near(screen(vertices[2]).x,170,.01);near(screen(vertices[2]).y,100,.01);
    assert.deepEqual(Array.from(mesh().parts[0].indices),[0,1,2,0,2,3]);
    gl('LoadPixelMatrix',10,20,20,10);quad(10,20,20,10);
    near(screen(mesh().vertices[2]).x,200,.01);near(screen(mesh().vertices[2]).y,110,.01);
    assert.ok(mesh()!==m);
    assert.ok(draw().drawOrder>first.drawOrder);
    s.commands.begin();assert.equal(s.commands.draws.length,0);
});

test('GL clips strips, lines and attributes at the eye and the sides of the viewport',()=>{
    const {s,api,gl,screen,draw,mesh,quad,mat,use}=fixture();
    gl('LoadOrtho');
    gl('Begin',5);
    for(const [x,y] of [[.25,0],[.25,1],[.75,0],[.75,1]])gl('Vertex3',x,y,0);
    gl('End');
    assert.deepEqual(Array.from(mesh().parts[0].indices),[0,1,2,2,1,3]);
    gl('Begin',2);
    gl('Color',M.color(0,0,0,1));gl('TexCoord2',0,0);gl('Vertex3',-.5,.5,0);
    gl('Color',M.color(1,1,1,1));gl('TexCoord2',1,0);gl('Vertex3',.5,.5,0);
    gl('Vertex3',.5,.5,0);gl('Vertex3',.5,1.5,0);
    gl('End');
    assert.equal(mesh().parts[0].indices.length,12);
    const p=mesh().vertices.map(v=>screen(v));
    near(p[0].x,0,.01);near(p[0].y,200.5,.01);near(p[1].x,300,.01);
    near(p[2].y,199.5,.01);near(p[5].y,400,.01);near(p[5].x,299.5,.01);
    near(mesh().colors[0].r,.5);near(mesh().uv[0].x,.5);
    gl('Begin',4);
    for(const [x,y] of [[-.5,.5],[.5,1],[.5,0]]){
        gl('Color',M.color(x+.5,y,0));gl('Vertex3',x,y,0);
    }
    gl('End');
    const clipped=mesh();
    assert.equal(clipped.parts[0].indices.length,6);
    for(const [i,p] of clipped.vertices.entries()){
        const {x,y}=screen(p);
        assert.ok(x>=-.01&&x<=600.01&&y>=-.01&&y<=400.01);
        near(clipped.colors[i].r,x/600+.5);
    }
    const before=draw();
    gl('Begin',1);gl('Vertex3',-1,0,0);gl('Vertex3',-1,1,0);gl('End');
    assert.ok(draw()===before);
    gl('LoadIdentity');gl('LoadProjectionMatrix',mat('Perspective',60,1.5,.3,100));
    gl('Begin',1);gl('Vertex3',-.4,0,1);gl('Vertex3',.2,0,-2);gl('End');
    assert.ok(draw()!==before);
    assert.equal(mesh().vertexCount,4);
    for(const v of mesh().vertices){
        const {x,y,z}=screen(v);
        assert.ok(x>=-.02&&x<=600.02&&z>=.299&&z<=2.001);
        near(Math.abs(y-200),.5,.01);
    }
    assert.throws(()=>gl('PopMatrix'));
    assert.throws(()=>gl('End'));
    assert.throws(()=>gl('Vertex3',1,2,3));
    assert.throws(()=>gl('Begin',6));
});

test('Nested manual render isolates matrices, pass snapshots and bindings from automatic cameras',()=>{
    const {s,gl,api,cameraCall,draw,mesh,quad,use}=fixture();
    const tex=api('RenderTexture','.ctor',null,160,90,16,0);
    cameraCall(2,'set_targetTexture',tex);
    const before=s.hook,history=[];
    let outer,inner;
    s.hook=(n,name,...args)=>{
        if(name==='OnPostRender'){
            history.push(n.id);
            if(n.id===1){
                gl('LoadOrtho');
                cameraCall(2,'Render');
                near(gl('get_modelview').m23,0);
                use('set_color',M.color(.9,.2,.3));
                use('SetInt','_ZWrite',1);
                use('SetPass',0);
                quad(.25,.25,.75,.75);outer=draw();
            }else{
                near(gl('get_modelview').m23,-3);
                gl('LoadPixelMatrix');
                use('set_color',M.color(.5,.4,.7));
                use('SetInt','_ZWrite',0);
                use('SetPass',0);
                quad(0,0,160,90);inner=draw();
            }
        }
        return before(n,name,...args);
    };
    s.tick(1/60);
    assert.deepEqual(history,[1,2]);
    assert.ok(inner.onlyCamera===s.map[2]&&outer.onlyCamera===s.map[1]);
    assert.ok(inner.captured&&!outer.captured);
    near(outer.parts[0].color.r,.9);near(inner.parts[0].color.r,.5);
    use('set_color',M.color(.25,.5,.5));
    near(outer.parts[0].color.r,.9);near(inner.parts[0].color.r,.5);
    assert.equal(+inner.stateBlock.depthState.writeEnabled,0);
    assert.equal(+outer.stateBlock.depthState.writeEnabled,1);
    const right=cameraCall(2,'WorldToScreenPoint',inner.drawMesh.mesh.vertices[2]);
    near(right.x,160,.01);near(right.y,90,.01);
    assert.equal(s.targets.active,null);
    near(gl('get_modelview').m23,-10);
});

test('An explicit GL destination gets one camera pass per scope and cannot leak into subsequent cameras',()=>{
    const {s,api,gl,mesh,draw,quad}=fixture();
    const rt=api('RenderTexture','.ctor',null,128,64,16,0);
    api('RenderTexture','set_active',null,rt);
    gl('LoadPixelMatrix');
    quad(16,16,48,48);
    const first=draw(),view=first.onlyCamera;
    quad(80,16,112,48);
    const next=draw();
    assert.ok(next.onlyCamera===view);
    assert.ok(view!==s.map[1]);
    assert.equal(view.projection.target,rt.id);
    assert.equal(s.commands.passes.size,1);
    const [pass]=s.targets.passes();
    assert.ok(pass.n===view);
    const vp=api('Matrix4x4','op_Multiply',null,s.cameras.projection(view.projection),s.cameras.view(view));
    const corner=api('Matrix4x4','MultiplyPoint',vp,mesh().vertices[2]);
    near((corner.x+1)*64,112,.01);near((corner.y+1)*32,48,.01);
    api('RenderTexture','set_active',null,null);
    gl('LoadOrtho');quad(.1,.1,.2,.2);
    assert.ok(draw().onlyCamera===s.map[1]);
    s.commands.begin();assert.equal(s.commands.passes.size,0);
});

test('DrawTexture splits fixed borders in screen pixels and converts source UVs once',()=>{
    const {api,s,mesh,screen,draw}=fixture();
    const tex={$type:'Texture2D',id:'tiles',width:64,height:32};
    const dst={x:120,y:25,width:160,height:80},src={x:.25,y:.25,width:.5,height:.625};
    api('Graphics','DrawTexture',null,dst,tex,src,6,8,4,2);
    const m=mesh();
    assert.equal(s.commands.draws.length,1);
    assert.equal(m.parts[0].indices.length,54);
    const p=draw().parts[0];
    assert.equal(p.texture,'tiles');
    near(p.color.r,1);near(p.color.a,1);
    const samples=m.vertices.map((pt,i)=>[screen(pt),m.uv[i]]);
    for(const [x,u] of [[120,.25],[126,.25+6/64],[272,.75-8/64],[280,.75]])
        for(const [y,v] of [[375,.875],[371,.75],[297,.3125],[295,.25]]){
            const entry=samples.find(([a])=>Math.abs(a.x-x)<.002&&Math.abs(a.y-y)<.002);
            assert.ok(entry,'missing seam '+x+' '+y);
            near(entry[1].x,u);near(entry[1].y,v);
        }
    assert.equal(draw().stateBlock.depthState.compareFunction,8);
    assert.equal(draw().stateBlock.depthState.writeEnabled,0);
    assert.equal(draw().stateBlock.rasterState.cullingMode,0);
});

test('DrawTexture clips UVs, respects LoadPixelMatrix and leaves the current pass untouched',()=>{
    const {api,gl,mesh,screen,draw,material,use,quad}=fixture();
    const tex={$type:'Texture2D',id:'fill',width:16,height:16};
    const dst={x:-20,y:10,width:40,height:35};
    api('Graphics','DrawTexture',null,dst,tex);
    const m=mesh();
    assert.ok(m.vertexCount>0);
    for(let i=0;i<m.vertexCount;i++){
        const p=screen(m.vertices[i]);
        near(m.uv[i].x,(p.x+20)/40);
        near(m.uv[i].y,(p.y-355)/35);
        assert.ok(p.x>=-.002&&p.x<=20.002);
    }
    gl('LoadPixelMatrix',0,600,0,400);
    gl('MultMatrix',api('Matrix4x4','Translate',null,M.v(50,90,0)));
    const uv={x:0,y:0,width:1,height:1};
    api('Graphics','DrawTexture',null,dst,tex,uv,0,0,0,0,M.color(.125,.5,.25,.5),null,-1);
    near(draw().parts[0].color.r,.25);
    near(screen(mesh().vertices[0]).x,30);near(screen(mesh().vertices[0]).y,100);
    const old=use('get_mainTexture');
    api('Graphics','DrawTexture',null,dst,tex,uv,0,0,0,0,M.color(.125,.5,.25,.5),material,0);
    assert.equal(draw().parts[0].texture,'fill');
    near(mesh().colors[0].r,.125);
    assert.equal(use('get_mainTexture'),old);
    quad(0,0,5,5);
    assert.notEqual(draw().parts[0].texture,'fill');
    assert.throws(()=>api('Graphics','DrawTexture',null,dst,tex,material,1));
});

test('Render object callbacks follow the active camera and re-evaluate the script set on resubmission',()=>{
    const s=polyScene({v:1,aspect:1.5,camera:1,viewportWidth:600,types:{Fixture:{OnRenderObject:0}},
        commands:true,renderHooks:true,immediateGL:true,targets:{},hasDisplay:true,mutableMeshes:[],
        nodes:[{id:1,camera:true,tag:'MainCamera',p:[0,0,-10],projection:{near:.3,far:100}},{id:2},{id:3}]},[]);
    const api=(type,k,t,...args)=>s.call(type,k,t,args);
    const cb=api('Rendering.CommandBuffer','.ctor',null);
    const send=()=>api('Graphics','ExecuteCommandBuffer',null,cb);
    const seen=[],prior=s.hook;
    let recursive=true;
    s.hook=(n,name,...args)=>{
        if(name==='OnRenderObject'){
            seen.push([n.id,api('Camera','get_current',null)?.$node?.id??0]);
            if(recursive){
                recursive=false;
                assert.throws(send,/Recursive OnRenderObject/);
            }
        }else prior(n,name,...args);
    };
    api('Rendering.CommandBuffer','InvokeOnRenderObjectCallbacks',cb);
    s.map[2].scripts.push({$type:'Fixture'});
    assert.deepEqual(seen,[]);
    send();
    assert.deepEqual(seen,[[2,0]]);
    s.map[3].scripts.push({$type:'Fixture'});
    send();
    assert.deepEqual(seen,[[2,0],[2,0],[3,0]]);
    s.map[2].scripts.length=0;
    s.cameras.call('SetupCurrent',null,[s.map[1].components.Camera]);
    send();
    assert.deepEqual(seen.at(-1),[3,1]);
    s.cameras.call('SetupCurrent',null,[null]);
    api('Rendering.CommandBuffer','Clear',cb);
    send();
    assert.equal(seen.length,4);
});

test('GL line strips assign each shared pixel centre once in both winding directions',()=>{
    const {gl,mesh,screen}=fixture();
    gl('LoadPixelMatrix',0,600,0,400);
    for(const dx of [-1,1])for(const dy of [-1,1]){
        const x=150.5,y=107.5;
        gl('Begin',2);
        gl('Vertex3',x-dx*100,y,0);
        gl('Vertex3',x,y,0);
        gl('Vertex3',x,y+dy*50,0);
        gl('End');
        const p=mesh().vertices.map(v=>screen(v));
        assert.equal(p.length,8);
        // Pixel centre sits after the first cap and inside the second.
        assert.ok((p[1].x-x)*dx<0&&(p[4].y-y)*dy<0);
        near(p[0].x,x-dx*100,.001);near(p[5].y,y+dy*50,.001);
        near(Math.abs(p[0].y-p[3].y),1,.001);
        near(Math.abs(p[4].x-p[7].x),1,.001);
    }
});
