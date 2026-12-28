import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import vm from 'node:vm';
import {polyMath,polyScene,pkg} from '../tools/runtime.mjs';

const M=polyMath();
const parameters=['cameraPosition','cameraDirection','cameraPlanes'].map(kind=>[kind,kind,kind,4]);
const fixture=()=>{
    const host={
        vec4:class extends Array {constructor(...xs){super();this.push(...xs)}},
        TextureFormat:{RGBA8Unorm:0},
        ProceduralTextureProvider:{createWithFormat:()=>({control:{setPixels(){}}})}
    };
    const apply=vm.runInNewContext(readFileSync(resolve(pkg,'Runtime~/panelPass.js'),'utf8')+';polyPanelPass',host)(M,'blank');
    const main={id:1,camera:true,tag:'MainCamera',p:[0,0,-12]},
        capture={id:2,camera:true,p:[1,2,-3],projection:{enabled:false}},
        mesh={id:3,kind:'MeshRenderer',layer:1,parts:[{mesh:'cube',meshShader:'test',materialId:1,color:[1,1,1,1]}]};
    const s=polyScene({v:1,camera:1,types:{},targets:{y:1,textureY:-1},hasDisplay:true,aspect:1.6,
        nodes:[main,capture,mesh],panelShaders:{test:{parameters}}},[],{});
    const pass={},item={pass};
    const camera=(name,...args)=>s.call('Camera',name,s.map[2].components.Camera,args);
    const write=(node=s.map[3])=>{
        apply(s,item,node,null,null,null,false,{meshShader:'test'});
        return ['cameraPosition','cameraDirection','cameraPlanes'].map(k=>Array.from(pass[k]));
    };
    return {s,camera,write};
};

test('Camera node follows the tagged view and updates the reused material',()=>{
    const {s,write}=fixture(),main=s.map[1];
    const [eye,ray]=write();
    assert.deepEqual(eye,[0,0,-12,0]);
    assert.deepEqual(ray,[0,0,1,1]);
    s.move(main,M.v(7,6,1));s.turn(main,M.q(0,1,0,0));
    const [moved,rotated]=write();
    assert.deepEqual(moved,[7,6,1,0]);
    assert.deepEqual(rotated,[0,0,-1,1]);
});

test('Camera shader inputs keep the render-to-texture view, clip planes and orthographic extents from submission',()=>{
    const {s,camera,write}=fixture();
    const target=s.call('RenderTexture','.ctor',null,[128,64,0,0]);
    camera('set_targetTexture',target);
    camera('set_orthographic',true);
    camera('set_orthographicSize',4);
    camera('set_aspect',2);
    camera('set_nearClipPlane',.5);
    camera('set_farClipPlane',80);
    s.turn(s.map[2],M.q(0,1,0,0));
    camera('Render');
    camera('set_targetTexture',null);
    camera('set_orthographic',false);
    camera('set_farClipPlane',500);
    s.move(s.map[2],M.v());s.turn(s.map[2],M.q());
    s.targets.passes();
    assert.equal(s.targets.draws.length,1);
    const [eye,ray,planes]=write(s.targets.draws[0]);
    assert.deepEqual(eye,[1,2,-3,1]);
    assert.deepEqual(ray,[0,0,-1,-1]);
    assert.deepEqual(planes,[.5,80,8,4]);
    assert.deepEqual(write()[0],[0,0,-12,0]);
});

test('Custom view matrices feed the Camera node even when the GameObject does not move',()=>{
    const {s,write}=fixture(),main=s.map[1].components.Camera;
    const view=s.cameras.view(s.map[2]);
    s.call('Camera','set_worldToCameraMatrix',main,[view]);
    assert.deepEqual(write()[0],[1,2,-3,0]);
    s.call('Camera','ResetWorldToCameraMatrix',main,[]);
    assert.deepEqual(write()[0],[0,0,-12,0]);
});
