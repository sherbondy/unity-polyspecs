import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath,polyClipMesh} from '../tools/runtime.mjs';

const fixture=()=>{
    const app=play('../Validation/Fixtures/deck');
    const s=app.state;
    return {...app,s,p:app.script('PointerDeckProbe'),n:s.find('Ribbon')};
};
const m=polyMath();

test('Unity C# rebuilds a custom MaskableGraphic only when dirty and matches five mesh and ten hit checks',()=>{
    const {s,p,n,tick}=fixture();
    tick(2);
    const before=n.parts[0].picture;
    assert.equal(before.vertices[1],-36);
    tick(3);
    assert.equal(p.done,1);assert.equal(p.streams,5);assert.equal(p.queries,10);
    assert.equal(p.ribbon.corners,4);
    const after=n.parts[0].picture;
    assert.notEqual(after,before);assert.equal(after.vertices[1],-31);
    tick(3);
    assert.equal(n.parts[0].picture,after);
    assert.equal(s.component(n,'UI.Graphic'),p.ribbon);
    assert.equal(s.component(n,'UI.MaskableGraphic'),p.ribbon);
    const call=(name,...args)=>s.call('UI.Graphic',name,p.ribbon,args);
    const ink=call('get_color');
    ink.a=.4;
    assert.notEqual(call('get_color').a,ink.a);
    call('set_color',ink);
    tick();
    assert.notEqual(n.parts[0].picture,after);
    assert.equal(n.parts[0].picture.vertices[35],.4);
    s.call('Behaviour','set_enabled',p.ribbon,[false]);
    tick();assert.equal(n.visible,false);
    s.call('Behaviour','set_enabled',p.ribbon,[true]);
    tick();assert.equal(n.visible,true);
});

test('RectMask2D clips vertex alpha, RGB and UVs along the original triangles',()=>{
    const {tick,n}=fixture();
    tick(6);
    const source=n.parts[0].picture,before=JSON.stringify(source);
    const cut=polyClipMesh(source,n.ui.planes);
    assert.equal(cut.stride,12);assert.equal(cut.indices.length,12);
    const values=cut.vertices;
    for(let i=0;i<values.length;i+=12){
        assert.ok(Math.abs(values[i])<=70.00001);
        const u=(values[i]+128)/256;
        assert.ok(Math.abs(values[i+6]-u)<1e-6);
        for(let k=8;k<12;k++){
            const lo=source.vertices[k],hi=source.vertices[24+k];
            assert.ok(Math.abs(values[i+k]-lo-(hi-lo)*u)<1e-6);
        }
    }
    assert.equal(JSON.stringify(source),before);
});

for(const modern of [false,true])test('All eight Unity stream operations match uGUI '+(modern?'2.7':'2.0'),()=>{
    const {s}=fixture();
    const file=modern?'reference67.json':'reference.json';
    const ref=JSON.parse(readFileSync('Validation/Fixtures/deck/'+file,'utf8'));
    if(modern){
        assert.match(ref.unity,/^6000\.7\./);
        s.doc.ugui=27;
    }
    const vertices=Array.from({length:6},(_,x)=>({...s.graphicMeshes.simple(),position:m.v(x+10)}));
    assert.equal(ref.rows.length,8);
    for(const row of ref.rows){
        const h=s.call('UI.VertexHelper','.ctor',null,[]);
        const call=(name,...args)=>s.call('UI.VertexHelper',name,h,args);
        for(const op of row.operations){
            if(op==='s')call('AddUIVertexStream',vertices.slice(3),[0,2,1]);
            if(op==='t')call('AddUIVertexTriangleStream',vertices.slice(0,3));
            if(op==='q')call('AddUIVertexQuad',vertices);
        }
        assert.equal(call('get_currentVertCount'),row.currentVertCount,row.operations);
        assert.equal(call('get_currentIndexCount'),row.currentIndexCount,row.operations);
        const result=[];
        for(let i=0;i<row.currentVertCount;i++){
            const value={};
            call('PopulateUIVertex',s.ref(value,'v'),i);
            result.push(value.v.position.x);
            value.v.position.x=99;
            assert.notEqual(h.vertices[i].position.x,99);
        }
        assert.deepEqual(result,row.pos);
        if(row.indices)assert.deepEqual(Array.from(h.indices),row.indices);
        if(row.operations==='qs'&&!modern)assert.throws(()=>call('GetUIVertexStream',[]),/index outside/);
        else{
            const stream=[];
            call('GetUIVertexStream',stream);
            assert.deepEqual(Array.from(stream,v=>v.position.x),
                (row.indices??(row.operations==='qs'?[0,2,1]:[0,1,2])).map(i=>row.pos[i]));
        }
        call('Dispose');
        assert.throws(()=>call('AddVert',vertices[0]),/disposed/);
    }
});

test('uGUI 2.7 round trips previous positions, UV2 and UV3 through quads, individual vertices and a Mesh',()=>{
    const {s}=fixture();
    s.doc.ugui=27;
    const helper=(...args)=>s.call('UI.VertexHelper','.ctor',null,args);
    let h=helper();
    const call=(name,...args)=>s.call('UI.VertexHelper',name,h,args);
    const vertex=i=>({...s.graphicMeshes.simple(),position:m.v(i,i%2,0),
        uv2:m.q(i+1,2,3,4),uv3:m.q(5,6,i+7,8),prevPosition:m.q(i+10,i+11,i+12,i+13)});
    const vertices=Array.from({length:5},(_,i)=>vertex(i));
    call('AddUIVertexQuad',vertices);
    const v=vertices[4];
    call('AddVert',v.position,v.color,v.uv0,v.uv1,v.uv2,v.uv3,v.normal,v.tangent,v.prevPosition);
    call('AddTriangle',0,2,4);
    const mesh=s.meshes.create('UI vertex attributes');
    call('FillMesh',mesh);
    call('Dispose');
    h=helper(mesh);
    assert.equal(call('get_currentVertCount'),5);
    assert.deepEqual(Array.from(h.indices),[0,1,2,2,3,0,0,2,4]);
    for(let i=0;i<vertices.length;i++){
        const value={};
        call('PopulateUIVertex',s.ref(value,'v'),i);
        for(const key of ['uv2','uv3','prevPosition']){
            const xyzw=p=>[p.x,p.y,p.z,p.w];
            assert.deepEqual(xyzw(value.v[key]),xyzw(vertices[i][key]),i+' '+key);
        }
    }
    call('Dispose');
    s.meshes.destroy(mesh);
});

test('uGUI 2.7 replaces nonempty streams independently and treats empty input as a no-op',()=>{
    const {s}=fixture();
    s.doc.ugui=27;
    const h=s.call('UI.VertexHelper','.ctor',null,[]);
    const stream=(...args)=>s.call('UI.VertexHelper','AddUIVertexStream',h,args);
    const verts=[0,1,2].map(x=>({...s.graphicMeshes.simple(),position:m.v(x)}));
    stream(verts,[0,1,2]);
    stream(verts.slice().reverse(),[]);
    assert.deepEqual(Array.from(h.indices),[0,1,2]);
    stream(null,[0,2,1]);
    stream([],null);
    s.call('UI.VertexHelper','AddUIVertexTriangleStream',h,[[]]);
    assert.deepEqual(Array.from(h.vertices,p=>p.position.x),[2,1,0]);
    assert.deepEqual(Array.from(h.indices),[0,2,1]);
});

test('Camera raycaster selection respects reversed graphics, display, masks, disabled modules and physics masks',()=>{
    const {s,p,tick}=fixture();
    tick(8);
    const point=s.call('Camera','WorldToScreenPoint',p.eye,[s.world(p.ribbon.$node).p]);
    const data=s.call('EventSystems.PointerEventData','.ctor',null,[p.system]);
    data.position=m.v2(point.x,point.y);
    const out=[];
    function query(){
        s.call('EventSystems.EventSystem','RaycastAll',p.system,[data,out]);
        return out.map(h=>h.gameObject.$node.name);
    }
    assert.deepEqual(query(),['Ribbon','Background']);
    data.displayIndex=1;
    assert.deepEqual(query(),[]);
    data.displayIndex=0;
    p.ribbon.$node.q=m.euler(m.v(0,180,0));
    assert.deepEqual(query(),['Background']);
    s.call('UI.GraphicRaycaster','set_ignoreReversedGraphics',p.front,[false]);
    assert.deepEqual(query(),['Ribbon','Background']);
    s.call('Behaviour','set_enabled',p.front,[false]);
    s.call('Behaviour','set_enabled',p.solid,[true]);
    s.call('Behaviour','set_enabled',p.flat,[true]);
    assert.deepEqual(query(),['Block','Tile']);
    assert.equal(out[0].module,p.solid);assert.equal(out[1].module,p.flat);
    s.call('EventSystems.PhysicsRaycaster','set_eventMask',p.solid,[0]);
    assert.deepEqual(query(),['Tile']);
    s.call('Behaviour','set_enabled',p.flat,[false]);
    assert.deepEqual(query(),[]);
});
