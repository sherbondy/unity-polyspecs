import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function fixture(options={}){
    const material={name:'Ink',mesh:'cube',color:[.25,.5,.75,1],materialId:1};
    const s=polyScene({v:1,camera:1,types:{},targets:{linear:true},hasDisplay:true,aspect:1.6,
        lines:true,materialOps:true,materialSchemas:{
            'Original':{_Color:'v'},'Substitute':{_Color:'v'},'NoMatch':{_Color:'v'}},
        materialDefaults:{1:{shader:'Original'}},
        shaderInfo:{Original:{tags:{family:'Mark'}},Substitute:{subshaders:[{family:'Paper'},{family:'Mark'}]},
            NoMatch:{tags:{family:'Paper'}}},
        nodes:[{id:1,camera:true,tag:'MainCamera',p:[0,0,-10]},
            {id:2,camera:true,p:[1,2,-3],projection:{enabled:false}},
            {id:3,name:'Ink',kind:'MeshRenderer',layer:1,p:[1,0,0],parts:[{...material}]},
            {id:4,name:'Stroke',kind:'LineRenderer',layer:1,parts:[{...material}],
                line:{points:[[0,0,0],[1,1,0]],widths:[1,1],colors:[[1,1,1,1]],width:.2}},
            {id:5,name:'Hidden layer',kind:'MeshRenderer',layer:2,parts:[{...material}]}],
        ...options},[],{});
    const call=(x,name,...args)=>s.call('Camera',name,x.components.Camera,args);
    const cam=(...args)=>call(s.map[2],...args),main=(...args)=>call(s.map[1],...args);
    const surface=()=>s.call('RenderTexture','.ctor',null,[128,96,0,0]);
    const shader=name=>s.call('Shader','Find',null,[name]);
    const obj=s.map[3],line=s.map[4],target=surface();
    cam('set_targetTexture',target);cam('set_cullingMask',2);
    return {s,obj,line,target,main,cam,surface,shader};
}
test('Camera submissions freeze strokes, world transforms and material values before layer restore and destruction',()=>{
    const {s,obj,line,target,cam}=fixture();
    const mat=s.call('Renderer','get_material',s.component(obj,'Renderer'),[]);
    cam('Render');
    obj.p.x=42;
    line.line.points[0].x=13;
    line.line.colors[0].r=.6;
    line.line.widths[0]=14;
    s.call('Material','set_color',mat,[{r:.3,g:.2,b:.1,a:1}]);
    cam('set_cullingMask',0);
    s.dispose(line);
    const list=s.targets.passes();
    assert.equal(list.length,1);
    assert.equal(list[0].info.mask,2);
    assert.equal(list[0].info.target,target.id);
    assert.equal(s.targets.draws.length,2);
    const [shape,stroke]=s.targets.draws;
    assert.equal(shape.p.x,1);
    assert.equal(stroke.line.points[0].x,0);
    assert.equal(stroke.line.colors[0].r,1);
    assert.equal(stroke.line.widths[0],1);
    assert.equal(stroke.onlyCamera,s.map[2]);
    assert.equal(s.call('Material','get_color',shape.parts[0].material,[]).r,.25);
    assert.equal(s.targets.passes().length,0);
    assert.equal(s.targets.draws.length,0);
});
test('Built-in replacement matches subshader tags, skips nonmatches and restores a persistent replacement after one draw',()=>{
    const {s,obj,cam,shader}=fixture(),replacement=shader('Substitute'),none=shader('NoMatch');
    cam('SetReplacementShader',replacement,'Family');
    cam('RenderWithShader',none,'family');
    s.targets.passes();
    assert.equal(s.targets.draws.length,0);
    cam('Render');s.targets.passes();
    assert.equal(s.targets.draws.length,2);
    assert.equal(s.targets.draws[0].parts[0].material.shader.name,'Substitute');
    cam('RenderWithShader',none,'');s.targets.passes();
    assert.equal(s.targets.draws[0].parts[0].material.shader.name,'NoMatch');
    cam('ResetReplacementShader');cam('Render');s.targets.passes();
    assert.equal(s.targets.draws[0].parts[0].material.shader.name,'Original');
    assert.equal(obj.parts[0].material.shader.name,'Original');
});
test('Scriptable camera pipelines retain authored shaders and execute dependent target draws in script order',()=>{
    const {s,cam,target,surface,shader,obj}=fixture({scriptableCamera:true});
    const b=surface();
    const mat=s.call('Renderer','get_material',s.component(obj,'Renderer'),[]);
    cam('RenderWithShader',shader('NoMatch'),'family');
    cam('set_targetTexture',b);
    obj.p.x=-4;cam('Render');
    let passes=s.targets.passes();
    assert.deepEqual(Array.from(passes,x=>x.info.target),[target.id,b.id]);
    assert.equal(s.targets.draws[0].parts[0].material.shader.name,mat.shader.name);
    assert.equal(s.targets.draws[0].p.x,1);
    assert.equal(s.targets.draws[2].p.x,-4);
    cam('Render');cam('set_targetTexture',target);cam('Render');cam('set_targetTexture',b);cam('Render');
    passes=s.targets.passes();
    assert.deepEqual(Array.from(passes,x=>x.info.target),[target.id,b.id]);
    cam('Render');s.call('RenderTexture','Release',b,[]);
    assert.equal(s.targets.passes().length,0);
});
test('A replacement on the main camera only affects its own view, and a failed one-shot render restores it',()=>{
    const {s,cam,main,shader}=fixture();
    const swap=shader('Substitute');
    main('SetReplacementShader',swap,'family');
    assert.throws(()=>main('RenderWithShader',shader('NoMatch'),'family'),/targetTexture/);
    const primary=s.targets.primaryView(s.map[1]);
    cam('Render');
    const passes=s.targets.passes(8,primary);
    assert.equal(s.targets.draws.length,5);
    assert.equal(s.targets.draws[0].captured,primary.captured);
    assert.equal(s.targets.draws[0].parts[0].material.shader.name,'Substitute');
    assert.equal(s.targets.draws[3].captured,passes[0].info.captured);
    assert.equal(s.targets.draws[3].parts[0].material.shader.name,'Original');
    main('ResetReplacementShader');
    assert.equal(s.targets.primaryView(s.map[1]),null);
});
