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

test('All eight Unity stream operations reproduce buffer counts, attributes and valid triangle sequences',()=>{
    const {s}=fixture();
    const ref=JSON.parse(readFileSync('Validation/Fixtures/deck/reference.json','utf8'));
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
        if(row.operations==='qs')assert.throws(()=>call('GetUIVertexStream',[]),/index outside/);
        call('Dispose');
        assert.throws(()=>call('AddVert',vertices[0]),/disposed/);
    }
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
