import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const pt=(x,y)=>({x,y});
const red={r:1,g:.1,b:.2,a:.8};

function setup(draw,settings={}){
    let paint=0,context;
    const program=[(s,[ctx])=>{
        context=ctx;paint++;
        const call=(t,n,x,...args)=>s.call('UIElements.'+t,n,x,args);
        const painter=call('MeshGenerationContext','get_painter2D',ctx);
        const op=(n,...args)=>call('Painter2D',n,painter,...args);
        draw({s,op,painter,call,ctx});
    }];
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,
        toolkit:{graphic:{mesh:'unit'}},panelData:true,painter:true,aspect:1.6,ortho:1,
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{width:480,height:300,
            root:{rect:[0,0,480,300]}}}}],...settings},program);
    const root=s.map[1].document.root;
    const visual=(name,...args)=>s.call('UIElements.VisualElement',name,root,args);
    visual('set_generateVisualContent',{id:0,args:1});
    const tick=()=>s.tick(1/60);
    const redraw=()=>{visual('MarkDirtyRepaint');tick()};
    const picture=(i=0)=>root.paint.nodes[i].parts[0].picture;
    return {s,root,visual,get context(){return context},get paints(){return paint},tick,redraw,picture};
}

function area(p){
    assert.equal(p.stride,12);
    assert.equal(p.indices.length%3,0);
    assert(p.vertices.every(Number.isFinite));
    const v=p.vertices;
    let total=0;
    for(let j=0;j<p.indices.length;j+=3){
        const [a,b,c]=p.indices.slice(j,j+3).map(i=>i*12);
        const twice=(v[b]-v[a])*(v[c+1]-v[a+1])-(v[b+1]-v[a+1])*(v[c]-v[a]);
        assert(twice<0,'all triangles should face the camera');
        total-=twice/2;
    }
    return total;
}
function polygon(op,points){
    op('MoveTo',points[0]);
    for(const p of points.slice(1))op('LineTo',p);
    op('ClosePath');
}
function box(x,y,w,h){
    return [pt(x,y),pt(x+w,y),pt(x+w,y+h),pt(x,y+h)];
}

test('Nonzero winding and even-odd fills preserve holes, concave notches and intersections',()=>{
    const outer=box(10,20,70,60),inner=box(30,40,20,20);
    const cases=[
        [0,[outer,inner],4200],
        [0,[outer,inner.slice().reverse()],3800],
        [1,[outer,inner],3800],
        [1,[[pt(0,0),pt(20,20),pt(20,0),pt(0,20)]],200],
        [0,[box(0,0,10,10),box(5,0,10,10)],150],
        [1,[box(0,0,10,10),box(5,0,10,10)],100],
        [0,[[pt(0,0),pt(80,0),pt(80,50),pt(40,50),pt(40,20),pt(0,20)]],2800]
    ];
    for(const [rule,paths,expected] of cases){
        const app=setup(({op})=>{
            op('set_fillColor',red);op('BeginPath');
            for(const q of paths)polygon(op,q);
            op('Fill',rule);
        });
        app.tick();
        const mesh=app.picture();
        assert.equal(area(mesh),expected);
        assert.deepEqual([...mesh.vertices.slice(8,12)],Object.values(red));
    }
});

test('Custom ink is retained across an idle frame, restyled without repainting, and released when unsubscribed',()=>{
    const app=setup(({op,call,ctx})=>{
        const root=call('MeshGenerationContext','get_visualElement',ctx);
        const rect=call('VisualElement','get_contentRect',root);
        op('BeginPath');polygon(op,box(rect.x,rect.y,rect.width,rect.height));op('Fill');
    });
    const {s,root}=app;
    app.tick();
    const initial=app.picture(),node=root.paint.nodes[0];
    assert.equal(area(initial),480*300);
    assert.equal(node.ui.ray,false);
    for(let i=0;i<40;i++)app.tick();
    assert.equal(app.paints,1);
    s.call('UIElements.IStyle','set_opacity',root.style,[.5]);app.tick();
    assert.equal(node.parts[0].color.a,.5);
    assert.equal(app.picture(),initial);
    s.call('UIElements.IStyle','set_paddingLeft',root.style,[24]);app.tick();
    assert.equal(app.paints,2);
    assert.equal(area(app.picture()),456*300);
    app.redraw();
    assert.equal(app.paints,3);
    assert.equal(node,root.paint.nodes[0]);
    assert.throws(()=>s.call('UIElements.MeshGenerationContext','Allocate',app.context,[4,6]),/only valid/);
    app.visual('set_generateVisualContent',null);app.tick();
    assert.equal(root.paint.nodes.length,0);
    assert(node.dead);
    assert.equal(s.nodes.length,3);
});

test('Angle units, clockwise and counterclockwise sweeps, round joins and caps',()=>{
    const app=setup(({op,call})=>{
        const radians=call('Angle','Radians',null,Math.PI);
        assert.equal(call('Angle','ToDegrees',radians),180);
        op('BeginPath');op('Arc',pt(100,100),80,call('Angle','Degrees',null,0),call('Angle','Turns',null,1),0);
        op('ClosePath');op('MoveTo',pt(140,100));op('Arc',pt(100,100),40,call('Angle','Gradians',null,0),call('Angle','Degrees',null,-360),1);
        op('ClosePath');op('Fill',0);
        op('BeginPath');op('set_lineWidth',20);op('set_lineCap',1);op('set_lineJoin',2);
        op('MoveTo',pt(220,60));op('LineTo',pt(300,60));op('LineTo',pt(300,140));op('Stroke');
    });
    app.tick();
    const target=Math.PI*(80*80-40*40)+160*20+100*Math.PI+100*(Math.PI/4-1);
    assert(Math.abs(area(app.picture())-target)<target*.008);
});

test('Rounded rectangles meet tangent points and both Bezier orders flatten without closing open strokes',()=>{
    const app=setup(({op})=>{
        op('BeginPath');op('MoveTo',pt(10,0));
        op('ArcTo',pt(80,0),pt(80,20),10);
        op('ArcTo',pt(80,40),pt(70,40),10);
        op('ArcTo',pt(0,40),pt(0,30),10);
        op('ArcTo',pt(0,0),pt(10,0),10);
        op('ClosePath');op('Fill',0);
        op('set_strokeColor',red);
        op('BeginPath');op('MoveTo',pt(100,50));
        op('QuadraticCurveTo',pt(125,0),pt(150,50));
        op('BezierCurveTo',pt(175,0),pt(175,100),pt(200,50));
        op('Stroke');
    });
    app.tick();
    const mesh=app.picture(),xs=mesh.vertices.filter((_,i)=>i%12===0);
    assert(Math.abs(Math.max(...xs)+40)<1);
    assert(mesh.indices.length>135);
    assert(Math.abs(area(mesh)-(3200-400+Math.PI*100+145))<30);
});

test('Mesh allocations preserve UV, tint, index bases, allocation order and texture boundaries',()=>{
    const app=setup(({s,op,ctx,call})=>{
        const tint={r:128,g:255,b:0,a:210};
        const points=[[10,30],[10,10],[30,10]].map(([x,y])=>({
            ...s.zero('UIElements.Vertex'),position:{x,y,z:0},uv:pt(x/40,y/40),tint
        }));
        const mesh=call('MeshGenerationContext','Allocate',ctx,3,3,null);
        assert.equal(call('MeshWriteData','get_vertexCount',mesh),3);
        assert.equal(call('MeshWriteData','get_indexCount',mesh),3);
        assert.deepEqual({...call('MeshWriteData','get_uvRegion',mesh)},{x:0,y:0,width:1,height:1});
        op('BeginPath');polygon(op,box(45,10,10,10));op('Fill');
        for(const p of points)call('MeshWriteData','SetNextVertex',mesh,p);
        for(const i of [0,1,2])call('MeshWriteData','SetNextIndex',mesh,i);
        const tex={id:'map'};
        call('MeshGenerationContext','DrawMesh',ctx,points,[0,1,2],tex);
        const h=call('MeshGenerationContext','Allocate',ctx,3,3,tex);
        call('MeshWriteData','SetAllVertices',h,points);
        call('MeshWriteData','SetAllIndices',h,[0,1,2]);
        points[0].position.x=0;
    });
    app.tick();
    const plain=app.picture(),map=app.picture(1);
    assert.equal(area(plain),300);
    assert.equal(area(map),400);
    assert.equal(map.texture,'map');
    assert.equal(app.root.paint.nodes.length,2);
    assert.equal(plain.vertices[0],-230);
    assert.deepEqual([...map.indices],[0,1,2,3,4,5]);
    assert.deepEqual([...map.vertices.slice(6,12)],[.25,.75,128/255,1,0,210/255]);
});

test('Invalid custom drawing fails before invalid values reach a Lens mesh',()=>{
    const cases=[
        [({op})=>op('MoveTo',pt(NaN,10)),/non-finite point/],
        [({call,ctx})=>call('MeshGenerationContext','Allocate',ctx,65536,3),/budget/],
        [({call,ctx})=>call('MeshGenerationContext','Allocate',ctx,2,2),/triangle/],
        [({call,ctx})=>call('MeshGenerationContext','Allocate',ctx,4,6),/incomplete/],
        [({call,ctx})=>call('MeshWriteData','SetNextIndex',call('MeshGenerationContext','Allocate',ctx,3,3),3),/index outside/],
        [({call,ctx})=>call('MeshWriteData','SetAllVertices',call('MeshGenerationContext','Allocate',ctx,3,3),[]),/untouched/],
    ];
    for(const [draw,error] of cases)assert.throws(()=>setup(draw).tick(),error);
});
