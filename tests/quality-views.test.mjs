import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function gallery(edit=true){
    const src=Buffer.alloc(4*(15+21));
    [-1,-1,0,-1,1,0,1,1,0,1,-1,0,0,0,-.25].forEach((n,i)=>src.writeFloatLE(n,4*i));
    const indices=[0,1,4,1,2,4,2,3,4,3,0,4,0,1,2,0,2,3,0,1,3];
    indices.forEach((n,i)=>src.writeInt32LE(n,60+4*i));
    const asset={name:'Folded card',n:5,format:0,flags:0,layout:[[0,0,3,0]],
        center:[0,0,-.125],size:[2,2,.25],parts:[[21,0,0,0]],bytes:src.toString('base64'),
        lodCount:3,lodCurve:[1,5],lods:[[[0,12],[12,6],[18,3]]]};
    const card={kind:'MeshRenderer',filter:true,filterMesh:0,parts:[{color:[1,1,1,1]}]};
    const s=polyScene({v:1,types:{},camera:1,hasDisplay:true,lodGroups:true,targets:{},mutableMeshes:[asset],
        meshData:edit,meshBuffers:edit,buffers:edit,
        host:{quality:{index:0,levels:[{meshLodThreshold:1},{meshLodThreshold:32}]}},
        nodes:[
            {id:1,camera:true,tag:'MainCamera',p:[0,0,-5],projection:{ortho:true,size:3}},
            {id:2,lod:{point:[0,0,0],size:5,levels:[{height:.15,ids:[3,4]},{height:.04,ids:[4]}]}},
            {...card,id:3,parent:2,forceMeshLod:1},
            {...card,id:4,parent:2,probeOverride:3,forceRenderingOff:true,rendererPriority:4},
            {...card,id:5,parent:2,forceMeshLod:2}
        ]},[],{bytes:x=>Buffer.from(x,'base64')});
    const call=(i,name,...args)=>s.call('Renderer',name,s.component(s.map[i],'Renderer'),args);
    const triangles=i=>s.meshes.draws(s.map[i])[0].data.indices;
    return {s,call,triangles,indices};
}

test('Shared meshes select and cache distinct index ranges per renderer, even without MeshData calls',()=>{
    for(const edit of [false,true]){
        const {s,call,triangles,indices}=gallery(edit);
        assert.equal(s.map[3].drawMesh.mesh,s.map[4].drawMesh.mesh);
        const first=triangles(3);
        assert.deepEqual(Array.from(first),indices.slice(12,18));
        assert.deepEqual(Array.from(triangles(5)),indices.slice(-3));
        call(3,'set_forceMeshLod',8);
        assert.equal(triangles(3),triangles(5));
        call(3,'set_forceMeshLod',1);
        assert.equal(triangles(3),first);
        call(3,'set_forceMeshLod',-1);
        assert.deepEqual(Array.from(triangles(3)),indices.slice(0,12));
        call(3,'set_meshLodSelectionBias',1.125);
        assert.equal(triangles(3),first);
        call(3,'set_meshLodSelectionBias',-2);
        assert.equal(triangles(3).length,12);
        call(3,'set_meshLodSelectionBias',0);
        const active=s.map[1];
        const span=s.cameras.pixels(active.projection).height;
        const diameter=Math.hypot(2,2,.25);
        // The vertical span covers 2^-3.5 diameters per pixel. The bias of 5 gives level 1.5.
        active.projection.size=.5*span*diameter*2**(-3.5);
        assert.equal(triangles(3).length,6);
        s.call('QualitySettings','SetQualityLevel',null,[1,true]);
        assert.equal(triangles(3).length,3);
        assert.equal(triangles(5).length,3);
        if(!edit)continue;
        const m=s.map[3].drawMesh.mesh;
        s.call('Mesh','SetLod',m,[0,2,{$type:'MeshLodRange',$struct:true,indexStart:0,indexCount:6}]);
        assert.deepEqual(Array.from(triangles(5)),indices.slice(0,6));
        assert.equal(triangles(3),triangles(5));
    }
});

test('A rendering override suppresses visibility without disabling the renderer, and cloning remaps group ownership',()=>{
    const {s,call}=gallery();
    assert.equal(call(4,'get_lodGroupMask'),3);
    assert.equal(call(3,'get_lodGroupMask'),1);
    assert.equal(call(5,'get_LODGroup'),null);
    assert.equal(call(4,'get_LODGroup'),s.map[2].lod);
    assert.equal(call(4,'get_rendererPriority'),4);
    assert.equal(call(4,'get_lightProbeProxyVolumeOverride').$node,s.map[3]);
    assert.equal(call(4,'get_enabled'),1);
    assert.equal(call(4,'get_isVisible'),0);
    call(4,'set_forceRenderingOff',0);
    assert.equal(call(4,'get_isVisible'),1);
    call(4,'set_enabled',0);
    call(4,'set_forceRenderingOff',1);
    call(4,'set_forceRenderingOff',0);
    assert.equal(call(4,'get_enabled'),0);
    assert.equal(call(4,'get_isVisible'),0);
    call(4,'set_rendererPriority',-20);
    const clone=s.call('Object','Instantiate',null,[s.component(s.map[2],'GameObject')]).$node;
    const nodes=s.nodes.filter(n=>n.parent===clone.id);
    assert.equal(nodes.length,3);
    const r=nodes.find(n=>n.rendererPriority===-20);
    assert.equal(call(r.id,'get_lodGroupMask'),3);
    assert.equal(call(r.id,'get_LODGroup'),clone.lod);
    assert.equal(call(r.id,'get_lightProbeProxyVolumeOverride').$node.parent,clone.id);
    assert.notEqual(call(r.id,'get_lightProbeProxyVolumeOverride').$node,s.map[3]);
});
