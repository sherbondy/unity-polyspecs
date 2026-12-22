import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';
const M=polyMath(),G='UI.Graphic';
function setup(hooks,version=20){
    const kind='Example.Control',methods=Object.values(hooks);
    const s=polyScene({v:1,ugui:version,nodes:[{id:1,kind,rect:[-10,-5,20,10],
        scripts:[{type:kind,enabled:true,fields:{},extension:G}],
        parts:[{mesh:1,color:[1,1,1,1],transparent:true}],
        ui:{ray:true,size:[20,10],ink:[1,1,1,1],customGraphic:true}}],
        types:{[kind]:Object.fromEntries(Object.keys(hooks).map((k,i)=>['$'+k,i]))},
        graphicMeshes:true,mutableMeshes:[],ui:true,layout:true,canvasApi:true,builtins:{whiteTexture:'white'},
        screen:{width:640,height:480}},methods);
    const n=s.map[1],x=n.scripts[0],part=()=>n.parts[0];
    const call=(k,...a)=>s.call(G,k,x,a),tick=()=>s.tick(1/60);
    return {s,n,x,part,call,tick};
}
test('Graphic.workerMesh is shared during generation and scoped to the running game',()=>{
    let first;
    const props={OnPopulateMeshLegacy(s,[x,m]){first=m;assert.equal(m,s.call(G,'get_workerMesh',null,[]))}};
    const {s,tick}=setup(props);
    const w=s.call(G,'get_workerMesh',null,[]);
    assert.equal(w.name,'Shared UI Mesh');
    tick();
    assert.equal(first,w);
    assert.notEqual(setup(props).s.call(G,'get_workerMesh',null,[]),w);
    w.$dead=true;
    assert.notEqual(w,s.call(G,'get_workerMesh',null,[]));
});
test('a custom Graphic can produce a fresh mesh, reuse its work buffer and clear a frame',()=>{
    let count=0,worker;
    const {tick,part,call}=setup({OnPopulateMeshLegacy(s,[x,m]){
        assert.equal(m.$type,'Mesh');
        if(worker)assert.equal(m,worker);
        worker=m;
        const mesh=(k,...args)=>s.call('Mesh',k,m,args);
        mesh('Clear');
        if(++count===3)return;
        mesh('set_vertices',[M.v(count,0,3),M.v(5,1),M.v(4,3)]);
        mesh('set_triangles',[0,1,2]);
        mesh('set_uv',[M.v2(),M.v2(.5,.25),M.v2(1,0)]);
        mesh('set_colors32',[M.color(0,255,0,255),M.color(255,0,0,255),M.color(255,0,0,255)]);
    }});
    tick();tick();
    const a=part().picture;
    assert.equal(count,1);
    assert.deepEqual([...a.indices],[0,1,2]);
    assert.deepEqual([a.vertices[0],a.vertices[2],a.vertices[9],a.vertices[18]],[1,-3,1,.5]);
    call('SetVerticesDirty');tick();
    assert.equal(count,2);assert.equal(a.vertices[0],1);assert.equal(part().picture.vertices[0],2);
    call('SetVerticesDirty');tick();
    assert.equal(part().picture.indices.length,0);
    assert.equal(part().picture.vertices.length,0);
});
test('a legacy base call dispatches the VertexHelper overload once and supports changing overloads at runtime',()=>{
    const seen=[];
    const {tick,part,call}=setup({
        OnPopulateMeshLegacy(s,[x,m]){
            seen.push('legacy');
            s.call(G,'OnPopulateMesh',x,[m]);
        },
        OnPopulateMesh(s,[x,h]){
            seen.push(h.$type);
            s.call(G,'OnPopulateMesh',x,[h]);
        }
    });
    tick();
    assert.deepEqual(seen,['legacy','UI.VertexHelper']);
    assert.equal(part().picture.vertices.length,48);
    assert.equal(part().picture.indices.length,6);
    assert.equal(call('get_useLegacyMeshGeneration'),1);
    call('set_useLegacyMeshGeneration',false);call('SetVerticesDirty');tick();
    assert.equal(call('get_useLegacyMeshGeneration'),0);
    assert.deepEqual(seen,['legacy','UI.VertexHelper','UI.VertexHelper']);
});
test('overridden mainTexture is refreshed on material dirtiness and base returns the shared white image',()=>{
    const out=[];let current='first';
    const {tick,part,call}=setup({get_mainTexture(s,[x]){
        const image=current?s.visual.texture(current):s.call(G,'get_mainTexture',x,[]);
        out.push(image?.id);return image;
    }},27);
    tick();assert.equal(part().texture,'first');
    current='second';call('SetVerticesDirty');tick();assert.equal(part().texture,'first');
    call('SetMaterialDirty');tick();assert.equal(part().texture,'second');
    current=null;call('SetMaterialDirty');tick();assert.equal(part().texture,'white');
    assert.deepEqual(out,['first','second','white']);
});
