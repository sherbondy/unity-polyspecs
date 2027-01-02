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

function clip(op,...loops){
    op('BeginPath');
    for(const loop of loops)polygon(op,loop);
    op('PushClip');
}
function solid(op,rect){
    op('BeginPath');
    polygon(op,rect);
    op('Fill');
}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' vs '+b);

test('Painter2D uses the saved clip, nested intersections and the restored parent in drawing order',()=>{
    const app=setup(({op})=>{
        clip(op,box(15,15,70,40).reverse());
        op('LineTo',pt(999,0));
        solid(op,box(0,0,100,100));
        clip(op,box(40,30,100,40));
        solid(op,box(0,0,100,100));
        op('PopClip');
        solid(op,box(0,0,100,100));
        op('PopClip');
        solid(op,box(0,0,100,100));
    });
    app.tick();
    near(area(app.picture()),2800+1125+2800+10000);
    assert.equal(app.context.painter.clips.length,0);
    app.redraw();
    near(area(app.picture()),16725);
});

test('concave, crossed, overlapping and hollow clip paths keep one layer of coverage',()=>{
    const cases=[
        [[box(0,0,40,40),box(10,8,10,20).reverse()],1400],
        [[box(0,0,40,40),box(30,0,30,30)],2200],
        [[box(0,0,20,20),box(30,0,30,30)],1300],
        [[[pt(0,0),pt(10,20),pt(10,0),pt(0,20)]],100],
        [[[pt(0,0),pt(60,0),pt(60,10),pt(20,10),pt(20,20),pt(0,20)]],800]
    ];
    for(const [loops,expected] of cases){
        const app=setup(({op})=>{
            clip(op,...loops);
            op('set_fillColor',red);
            solid(op,box(-5,-10,90,100));
        });
        app.tick();
        near(area(app.picture()),expected);
    }
});

test('clipped strokes preserve the gradient, alpha and area at both new endpoints',()=>{
    const app=setup(({op})=>{
        clip(op,box(20,10,65,50));
        op('set_lineWidth',6);
        op('set_strokeGradient',{
            colorKeys:[{time:0,color:{r:0,g:1,b:0}},{time:1,color:{r:1,g:0,b:0}}],
            alphaKeys:[{time:0,alpha:0},{time:1,alpha:1}]
        });
        op('BeginPath');op('MoveTo',pt(0,28));op('LineTo',pt(100,28));op('Stroke');
    });
    app.tick();
    const p=app.picture();
    near(area(p),390);
    const v=p.vertices;
    for(let i=0;i<v.length;i+=12){
        const t=(v[i]+240)/100;
        assert.ok(t>=.199999&&t<=.850001);
        near(v[i+8],t);near(v[i+9],1-t);near(v[i+11],t);
    }
});

test('empty and disjoint intersections cannot escape the current draw, raw allocations ignore clips',()=>{
    const app=setup(({op,call,ctx})=>{
        clip(op);
        solid(op,box(0,0,100,100));
        op('PopClip');
        clip(op,box(0,0,20,20));
        clip(op,box(70,0,30,20));
        solid(op,box(0,0,100,100));
        const h=call('MeshGenerationContext','Allocate',ctx,3,3,null);
        for(const [x,y] of [[0,0],[8,0],[0,3]])
            call('MeshWriteData','SetNextVertex',h,{position:{x,y,z:0},tint:red,uv:pt(0,0)});
        call('MeshWriteData','SetAllIndices',h,[0,1,2]);
    });
    app.tick();
    near(area(app.picture()),12);
    assert.equal(app.context.painter.clips.length,0);
});


test('dash pattern reads and writes respect span ranges, destination capacity and snapshot semantics',()=>{
    const app=setup(({op})=>{
        const original=[19,3,5,2,1,42];
        const span=(values,first,length)=>({$type:'System.Span`1',values,first,length});
        op('SetDashPattern',span(original,1,4));
        original[1]=111;
        assert.equal(op('GetDashPattern',span(null,0,0)),4);
        const copy=new Array(6).fill(-1);
        assert.equal(op('GetDashPattern',span(copy,2,2)),0);
        assert.ok(copy.every(v=>v===-1));
        assert.equal(op('GetDashPattern',span(copy,1,4)),4);
        assert.deepEqual(copy,[-1,3,5,2,1,-1]);
        op('set_dashPattern',span([2,-1],0,2));
        assert.equal(op('GetDashPattern',span(null,0,0)),0);
        op('SetDashPattern',0,.0001);
        assert.equal(op('GetDashPattern',span(null,0,0)),0);
        op('SetDashPattern',2,5);
        assert.equal(op('GetDashPattern',span(null,0,0)),2);
        op('SetDashPattern',span([9],0,1));
        assert.equal(op('GetDashPattern',span(null,0,0)),1);
    });
    app.tick();
});

test('dash and gap lengths advance along the line, with wraparound, odd repeats and solid fallback',()=>{
    for(const [pattern,offset,length,visible] of [
        // At offset +2 the visible intervals over [0,25] are [0,4], [8,14] and [18,24].
        [[6,4],0,23,15],[[6,4],2,25,16],[[6,4],-2,23,13],[[6,4],22,25,16],
        [[3,2,1],0,24,12],[[2,0],0,23,23],[[4],0,23,23],[[2,-1],0,23,23],[[0,0],0,23,23]
    ]){
        const app=setup(({op})=>{
            op('set_lineWidth',2);
            if(pattern.length===2)op('SetDashPattern',...pattern);else op('SetDashPattern',pattern);
            op('set_dashOffset',offset);
            assert.equal(op('get_dashOffset'),offset);
            op('BeginPath');op('MoveTo',pt(0,22));
            op('LineTo',pt(1,22));op('LineTo',pt(10,22));op('LineTo',pt(length,22));
            op('Stroke');
        });
        app.tick();
        near(area(app.picture()),2*visible);
    }
});

test('zero-length dashes can produce round dots and clipped gradients follow the full path',()=>{
    const dots=setup(({op})=>{
        op('set_lineWidth',6);op('set_lineCap',1);op('SetDashPattern',0,12);
        op('MoveTo',pt(5,5));op('LineTo',pt(30,5));op('Stroke');
    });
    dots.tick();
    const dottedArea=area(dots.picture());
    assert.ok(dottedArea>79&&dottedArea<=Math.PI*27);
    const line=setup(({op})=>{
        clip(op,box(45,5,40,20));
        op('set_strokeGradient',{
            colorKeys:[{time:0,color:{r:0,g:0,b:0}},{time:1,color:{r:1,g:0,b:0}}],
            alphaKeys:[{time:0,alpha:1},{time:1,alpha:1}]
        });
        op('set_lineWidth',4);op('SetDashPattern',10,10);
        op('BeginPath');op('MoveTo',pt(0,12));op('LineTo',pt(100,12));op('Stroke');
    });
    line.tick();
    near(area(line.picture()),80);
    const v=line.picture().vertices;
    for(let j=0;j<v.length;j+=12)near(v[j+8],(v[j]+240)/100);
});

test('closed strokes retain the join at the contour origin and invalid dash patterns are bounded',()=>{
    const app=setup(({op})=>{
        op('set_lineWidth',2);op('SetDashPattern',15,5);op('set_dashOffset',7);
        op('BeginPath');polygon(op,box(10,10,30,30));op('Stroke');
    });
    app.tick();
    near(area(app.picture()),180);
    const bad=setup(({op})=>op('SetDashPattern',NaN,1));
    assert.throws(()=>bad.tick(),/non-finite dash/);
});


const vectorImage='UIElements.VectorImage';
const vectorOptions={types:{$factory:{[vectorImage]:{kind:'asset'}}}};

// The outside antialias fringe belongs to the triangles but not to the
// authored path. Integrate the exact 50% isocontour for transformed bounds
// and area, and validate both its winding and the original draw stream.
function coverage(p,opacity=1){
    area(p);
    const v=p.vertices,indices=[],vertices=[];
    let peak=0;
    for(let i=11;i<v.length;i+=12){
        assert(v[i]>=0&&v[i]<=opacity+1e-6);
        peak=Math.max(peak,v[i]);
    }
    near(peak,opacity);
    const half=opacity*.5;
    for(let i=0;i<p.indices.length;i+=3){
        const poly=[];
        let a=p.indices[i+2]*12;
        for(let j=0;j<3;j++){
            const b=p.indices[i+j]*12;
            const x=v[a+11]-half,y=v[b+11]-half;
            if(x*y<0){
                const u=x/(x-y);
                const r=Array.from(v.slice(a,a+12),(f,k)=>f+(v[b+k]-f)*u);
                poly.push(r);
            }
            if(y>=0)poly.push(v.slice(b,b+12));
            a=b;
        }
        if(poly.length<3)continue;
        const id=vertices.length/12;
        for(const v of poly)vertices.push(...v);
        for(let j=2;j<poly.length;j++)indices.push(id,id+j-1,id+j);
    }
    return {vertices,indices,stride:12};
}

test('saving detached paths keeps an analytic pixel edge, including gradient stops, tints and transparent gaps',()=>{
    for(const mode of ['solid','linear','radial','textured']){
        const app=setup(({s,call,ctx})=>{
            const p=call('Painter2D','.ctor',null);
            const draw=(name,...args)=>call('Painter2D',name,p,...args);
            const asset=s.call('ScriptableObject','CreateInstance',null,[],vectorImage);
            if(mode==='linear')draw('set_fillGradient',call('FillGradient','MakeLinearGradient',null,sun,sky,
                pt(0,0),pt(12,6),0));
            if(mode==='radial')draw('set_fillGradient',call('FillGradient','MakeRadialGradient',null,sun,sky,
                pt(10,10),8,pt(6,7),2));
            if(mode==='textured')draw('set_fillTexture',{id:'tile',width:4,height:4});
            if(mode==='solid')draw('set_fillColor',sky);
            draw('set_opacity',.75);
            const points=box(-3,-8,24,16);
            solid(draw,mode==='linear'?points.reverse():points);
            assert.equal(draw('SaveToVectorImage',asset),1);
            near(asset.width,24);near(asset.height,16);
            draw('Clear');draw('Dispose');
            call('MeshGenerationContext','DrawVectorImage',ctx,asset,pt(14,32),{unit:0,value:0},pt(1,1));
        },vectorOptions);
        app.tick();
        const p=app.picture();
        for(const k of [.5,6.5,15.5]){
            near(samplePicture(p,37.5,32+k)[3],.75);
            near(samplePicture(p,38,32+k)[3],.375);
            const outer=samplePicture(p,38.5,32+k);
            // The player reports alpha 12/255 half a pixel outside a
            // 75% opaque edge. Allow one channel step for vertex sampling.
            assert.ok(outer&&Math.abs(255*outer[3]-12)<=1,mode+' '+outer);
            assert.equal(samplePicture(p,38.9,32+k),null);
        }
    }
});

test('detached vector images capture their own coordinates, winding and retained geometry after Clear and Dispose',()=>{
    let saved,clone;
    const app=setup(({call,s,ctx})=>{
        saved=s.call('ScriptableObject','CreateInstance',null,[],vectorImage);
        const painter=call('Painter2D','.ctor',null);
        const draw=(name,...args)=>call('Painter2D',name,painter,...args);
        assert.equal(call('VectorImage','get_width',saved),0);
        draw('set_fillColor',red);
        solid(draw,box(-14,35,20,40));
        assert.equal(draw('SaveToVectorImage',saved),1);
        assert.equal(call('VectorImage','get_width',saved),20);
        assert.equal(call('VectorImage','get_height',saved),40);
        clone=s.call('Object','Instantiate',null,[saved]);
        draw('Clear');
        assert.equal(draw('get_lineWidth'),1);
        assert.equal(draw('SaveToVectorImage',saved),1);
        assert.equal(call('VectorImage','get_width',saved),0);
        assert.equal(call('VectorImage','get_width',clone),20);
        s.release(painter);draw('Dispose');
        assert.throws(()=>draw('BeginPath'),/context/);
        call('MeshGenerationContext','DrawVectorImage',ctx,null,pt(0,0),{unit:0,value:0},pt(1,1));
        call('MeshGenerationContext','DrawVectorImage',ctx,clone,pt(110,170),{unit:0,value:90},pt(-2,1.5));
    },vectorOptions);
    app.tick();
    const p=coverage(app.picture(),.8);
    near(area(p),2400);
    const x=[],y=[];
    for(let i=0;i<p.vertices.length;i+=12){
        x.push(p.vertices[i]+240);y.push(150-p.vertices[i+1]);
        near(p.vertices[i+9],.1);
    }
    near(Math.min(...x),50);near(Math.max(...x),110);
    near(Math.min(...y),130);near(Math.max(...y),170);
});

test('panel painters do not support saving or clearing their caller’s drawing',()=>{
    const app=setup(({op,s})=>{
        const image=s.call('ScriptableObject','CreateInstance',null,[],vectorImage);
        solid(op,box(5,30,10,15));
        op('Clear');
        assert.equal(op('SaveToVectorImage',image),0);
    },vectorOptions);
    app.tick();
    near(area(app.picture()),150);
});


test('Image switches between a vector, a texture and a sprite without a stale batch or tint',()=>{
    const {s,root,tick}=setup(()=>{},vectorOptions);
    const call=(type,fn,target,...args)=>s.call('UIElements.'+type,fn,target,args);
    const image=call('Image','.ctor',null);
    Object.assign(image.style,{width:90,height:90});
    call('VisualElement','Add',root,image);
    const painter=call('Painter2D','.ctor',null);
    const draw=(fn,...args)=>call('Painter2D',fn,painter,...args);
    const asset=s.call('ScriptableObject','CreateInstance',null,[],vectorImage);
    const read=()=>image.paint.nodes[0].parts[0].picture;
    draw('set_fillColor',red);
    solid(draw,box(10,30,50,25));
    assert.equal(draw('SaveToVectorImage',asset),1);
    call('Image','set_vectorImage',image,asset);
    assert.equal(call('Image','get_vectorImage',image),asset);
    assert.equal(call('Image','get_sprite',image),null);
    assert.equal(call('Image','get_image',image),null);
    tick();
    const first=read();
    near(area(coverage(first,.8)),4050);
    assert.equal(image.node.parts[0].texture,undefined);
    assert.equal(image.node.parts[0].color.a,0);
    tick();
    assert.equal(read(),first);
    call('Image','set_scaleMode',image,0);
    tick();
    near(area(coverage(read(),.8)),8100);
    call('Image','set_scaleMode',image,1);
    call('Image','set_tintColor',image,{r:.75,g:.5,b:.8,a:.5});
    tick();
    const crop=read();
    near(area(crop),8100);near(area(coverage(crop,.4)),8100);
    for(let i=0;i<crop.vertices.length;i+=12){
        assert(Math.abs(crop.vertices[i])<=45.00001&&Math.abs(crop.vertices[i+1])<=45.00001);
        near(crop.vertices[i+8],.75);near(crop.vertices[i+9],.05);assert(crop.vertices[i+11]>=0&&crop.vertices[i+11]<=.400001);
    }
    const texture={$type:'Texture2D',id:'stone',width:2,height:2};
    call('Image','set_image',image,texture);tick();
    assert.equal(image.paint.nodes.length,0);
    assert.equal(image.node.parts[0].texture,'stone');
    assert.equal(call('Image','get_vectorImage',image),null);
    assert.equal(call('Image','get_sprite',image),null);
    assert.equal(call('Image','get_image',image),texture);
    const sprite={$type:'Sprite',texture:'wood',quad:83,rect:[0,0,45,90]};
    call('Image','set_sprite',image,sprite);tick();
    assert.equal(call('Image','get_sprite',image),sprite);
    assert.equal(call('Image','get_image',image),null);
    assert.equal(image.node.parts[0].texture,'wood');
    call('Image','set_vectorImage',image,asset);
    call('Image','set_scaleMode',image,2);
    tick();
    near(area(coverage(read(),.4)),4050);
    assert.equal(image.node.parts[0].texture,undefined);
    draw('Clear');
    solid(draw,box(30,45,5,5));
    draw('SaveToVectorImage',asset);
    call('VisualElement','MarkDirtyRepaint',image);
    tick();
    near(area(coverage(read(),.5)),8100);
    draw('Dispose');
    call('Image','set_vectorImage',image,null);tick();
    assert.equal(image.paint.nodes.length,0);
});

test('a VectorImage background paints even if the element has no drawing callback',()=>{
    const {s,root,tick}=setup(()=>{},vectorOptions);
    const call=(type,fn,target,...args)=>s.call('UIElements.'+type,fn,target,args);
    const tile=call('VisualElement','.ctor',null);
    Object.assign(tile.style,{width:64,height:32});
    call('VisualElement','Add',root,tile);
    const painter=call('Painter2D','.ctor',null);
    const draw=(fn,...args)=>call('Painter2D',fn,painter,...args);
    const asset=s.call('ScriptableObject','CreateInstance',null,[],vectorImage);
    solid(draw,box(-3,-4,50,25));
    draw('SaveToVectorImage',asset);
    const bg=call('Background','FromVectorImage',null,asset);
    call('IStyle','set_backgroundImage',tile.style,bg);tick();
    assert.equal(call('Background','get_vectorImage',bg),asset);
    near(area(coverage(tile.paint.nodes[0].parts[0].picture)),2048);
    call('IStyle','set_backgroundImage',tile.style,null);tick();
    assert.equal(tile.paint.nodes.length,0);
});

test('Image UVs map source pixels from the upper left and survive an unrelated null setter',()=>{
    const {s,root,tick}=setup(()=>{},vectorOptions);
    const image=s.call('UIElements.Image','.ctor',null,[]);
    const op=(fn,...a)=>s.call('UIElements.Image',fn,image,a);
    Object.assign(image.style,{width:100,height:100});
    s.call('UIElements.VisualElement','Add',root,[image]);
    const sheet={$type:'Texture2D',id:'sheet',width:400,height:200};
    op('set_image',sheet);
    op('set_sourceRect',{x:100,y:25,width:200,height:50});
    op('set_sprite',null);
    tick();
    assert.equal(op('get_image'),sheet);
    assert.deepEqual({...op('get_uv')},{x:.25,y:.625,width:.5,height:.25});
    assert.deepEqual({...op('get_sourceRect')},{x:100,y:25,width:200,height:50});
    assert.deepEqual(Array.from(image.node.rect),[-50,-12.5,100,25]);
    assert.deepEqual(Array.from(image.node.parts[0].uv),[.5,.25,.25,.625]);
    op('set_scaleMode',1);
    tick();
    assert.deepEqual(Array.from(image.node.parts[0].uv),[.125,.25,.4375,.625]);
    const uv=op('get_uv');
    uv.x=0;
    assert.equal(op('get_uv').x,.25);
    op('set_uv',uv);
    tick();
    assert.deepEqual(Array.from(image.node.parts[0].uv),[.125,.25,.1875,.625]);
    op('set_image',null);
    assert.deepEqual({...op('get_uv')},{x:0,y:0,width:1,height:1});
    assert.deepEqual({...op('get_sourceRect')},{x:0,y:0,width:0,height:0});
});

test('cropping a retained vector image clips to the chosen subrect and excludes the other half',()=>{
    const {s,root,tick}=setup(()=>{},vectorOptions);
    const call=(type,fn,target,...args)=>s.call('UIElements.'+type,fn,target,args);
    const image=call('Image','.ctor',null);
    Object.assign(image.style,{width:80,height:120});
    call('VisualElement','Add',root,image);
    const painter=call('Painter2D','.ctor',null);
    const draw=(fn,...args)=>call('Painter2D',fn,painter,...args);
    const asset=s.call('ScriptableObject','CreateInstance',null,[],vectorImage);
    draw('set_fillColor',red);solid(draw,box(-30,30,50,25));
    draw('set_fillColor',{r:0,g:1,b:0,a:1});solid(draw,box(20,30,50,25));
    draw('SaveToVectorImage',asset);
    call('Image','set_vectorImage',image,asset);
    for(const left of [0,50,0]){
        call('Image','set_sourceRect',image,{x:left,y:0,width:50,height:25});
        tick();
        const p=image.paint.nodes[0].parts[0].picture;
        near(area(coverage(p,left?1:.8)),3200);
        for(let i=0;i<p.vertices.length;i+=12){
            assert(Math.abs(p.vertices[i])<=40.0001&&Math.abs(p.vertices[i+1])<=20.0001);
            near(p.vertices[i+8],left?0:1);
        }
    }
});


const sky={r:0,g:0,b:1,a:1},sun={r:1,g:0,b:0,a:1};
function samplePicture(p,x,y){
    const v=p.vertices,ix=p.indices;
    for(let i=ix.length-3;i>=0;i-=3){
        const a=ix[i]*12,b=ix[i+1]*12,c=ix[i+2]*12;
        const bx=v[b]-v[a],by=v[b+1]-v[a+1],cx=v[c]-v[a],cy=v[c+1]-v[a+1];
        const det=bx*cy-by*cx;
        if(Math.abs(det)<1e-9)continue;
        const dx=x-240-v[a],dy=150-y-v[a+1];
        const u=(dx*cy-dy*cx)/det,w=(bx*dy-by*dx)/det;
        if(u<-1e-6||w<-1e-6||u+w>1.000001)continue;
        return [8,9,10,11,6,7].map(j=>v[a+j]*(1-u-w)+v[b+j]*u+v[c+j]*w);
    }
    return null;
}

test('FillGradient maps linear clamp, repeat and mirrored stops in painter space before clipping',()=>{
    for(const mode of [0,1,2]){
        const app=setup(({call,op})=>{
            const gradient=call('FillGradient','MakeLinearGradient',null,sun,sky,pt(40,0),pt(100,0),mode);
            op('set_fillGradient',gradient);
            const end=call('FillGradient','get_end',gradient);
            end.x=400;
            call('FillGradient','set_end',gradient,pt(500,0));
            assert.equal(op('get_fillGradient').end.x,100);
            assert.equal(op('get_fillGradient').gradient,gradient.gradient);
            op('BeginPath');polygon(op,box(5,20,200,40));op('PushClip');
            solid(op,box(0,0,240,80));op('PopClip');
            op('set_fillColor',red);
            solid(op,box(5,90,220,20));
        },{curves:true});
        app.tick();
        const p=app.picture();
        assert.equal(samplePicture(p,10,10),null);
        near(area(p),200*40+220*20);
        near(samplePicture(p,18,94)[3],.8);
        for(const x of [7,33,43,67,99,101,137,159,162,192]){
            const t=(x-40)/60;
            const u=mode===0?t-Math.floor(t):mode===1?Math.max(0,Math.min(1,t)):1-Math.abs(t-2*Math.floor(t/2)-1);
            const rgba=samplePicture(p,x,37);
            near(rgba[0],1-u);
            near(rgba[2],u);
            near(rgba[3],1);
        }
    }
});

test('vertical Painter2D focus is measured from the lower side of the gradient circle',()=>{
    const app=setup(({call,op})=>{
        const g=call('FillGradient','MakeRadialGradient',null,sun,sky,pt(100,75),50,pt(120,60),1);
        op('set_fillGradient',g);
        solid(op,box(0,0,200,150));
    },{curves:true});
    app.tick();
    const p=app.picture();
    for(const [x,y,t] of [[120,90,0],[120,60,30/(15+Math.sqrt(2100))],[120,105,15/(Math.sqrt(2100)-15)]]){
        const c=samplePicture(p,x,y);
        assert(Math.abs(c[2]-t)<.012,c[2]+' vs '+t);
    }
});

test('radial gradients preserve an off-centre focus, a clamped rim and color changes inside a large triangle',()=>{
    const app=setup(({call,op})=>{
        const g=call('FillGradient','MakeRadialGradient',null,sun,sky,pt(100,75),50,pt(120,75),1);
        op('set_fillGradient',g);
        assert.equal(call('FillGradient','get_gradientType',g),1);
        solid(op,box(0,0,200,150));
    },{curves:true});
    app.tick();
    const p=app.picture();
    near(area(p),30000);
    for(const [x,y,at] of [[120,75,0],[85,75,.5],[135,75,.5],[36,75,1],[190,20,1],[120,95,20/Math.sqrt(2100)]]){
        const rgb=samplePicture(p,x,y);
        assert(Math.abs(rgb[2]-at)<.012,rgb[2]+' vs '+at);
    }
});

test('gradient strokes preserve intermediate stops, opacity and path distance across a clip',()=>{
    const app=setup(({call,op,s})=>{
        const g=s.call('Gradient','.ctor',null,[]);
        s.call('Gradient','set_colorKeys',g,[[{color:sun,time:0},{color:{r:0,g:1,b:0,a:1},time:.4},{color:sky,time:1}]]);
        s.call('Gradient','set_alphaKeys',g,[[{alpha:.2,time:0},{alpha:1,time:1}]]);
        const ink=call('FillGradient','MakeLinearGradient',null,g,pt(20,40),pt(120,40),1);
        op('set_strokeFillGradient',ink);
        op('set_lineWidth',10);
        op('BeginPath');polygon(op,box(30,10,100,100));op('PushClip');
        op('BeginPath');op('MoveTo',pt(10,40));op('LineTo',pt(180,40));op('Stroke');
    },{curves:true});
    app.tick();
    const p=app.picture();
    near(area(p),1000);
    near(samplePicture(p,60,40)[1],1);
    near(samplePicture(p,70,40)[3],.6);
    near(samplePicture(p,90,40)[2],.5);
    assert.equal(samplePicture(p,29,40),null);
});

test('texture fills retain the unclipped UV mapping and do not leak a texture into subsequent commands',()=>{
    const app=setup(({op})=>{
        const texture={$type:'Texture2D',id:'paper',width:20,height:10};
        op('set_fillTexture',texture);
        assert.equal(op('get_fillTexture'),texture);
        op('BeginPath');polygon(op,box(60,40,40,60));op('PushClip');
        solid(op,box(10,10,200,120));op('PopClip');
        op('set_fillColor',red);
        solid(op,box(110,30,10,30));
    });
    app.tick();
    const p=app.picture();
    assert.equal(p.texture,'paper');
    const s=samplePicture(p,70,40);
    near(s[4],.3);near(s[5],.75);
    assert.equal(app.picture(1).texture,undefined);
});

// The managed vector module assigns these fields on a ScriptableObject at runtime.
function runtimeVector(s,atlas=false){
    const value=s.call(vectorImage,'.ctor',null,[]);
    const vertices=[pt(0,0),pt(12,0),pt(12,9),pt(0,9)].map(({x,y})=>({
        $type:'UIElements.VectorImageVertex',$struct:true,position:{x,y,z:0},uv:pt(x/12,y/9),
        tint:{r:255,g:17,b:0,a:153},settingIndex:atlas?1:0
    }));
    return Object.assign(value,{size:pt(12,9),vertices,indices:new Uint16Array([0,1,2,2,3,0]),
        settings:atlas?[null,{gradientType:0,addressMode:1,location:{x:0,y:0,width:32,height:1},radialFocus:pt(0,0)}]:[],
        atlas:atlas?{$type:'Texture2D',id:':pixels:1',width:32,height:3}:null});
}
// Captured VectorImage fields use the same normalized distances as a
// runtime VectorImageVertex stream. Keep the two-pixel fringe transparent
// beyond the actual coverage ramp. Both surfaces share a boundary.
function feathered(s,atlas=false){
    const value=runtimeVector(s,atlas);
    value.vertices=[[0,0,0,0],[12,0,0,1],[12,9,0,1],[0,9,0,0],
        [12,0,0,1],[14,0,1,2],[14,9,1,2],[12,9,0,1]].map(([x,y,u,v])=>({
        $type:'UIElements.VectorImageVertex',$struct:true,position:{x,y,z:0},uv:pt(x/12,y/9),
        tint:{r:255,g:17,b:0,a:153},settingIndex:atlas?1:0,vertexFlags:8,
        circle:{x:u,y:v,z:-9999.9,w:-9999.9}
    }));
    value.indices=[0,1,2,2,3,0,4,5,6,6,7,4];
    return value;
}
test('vector edges carry subpixel coverage through tint, rotation, scaling and gradient lookup',()=>{
    for(const atlas of [false,true]){
        const app=setup(({call,ctx})=>{
            call('MeshGenerationContext','DrawVectorImage',ctx,image,pt(10,10),{unit:0,value:0},pt(1,1));
            call('MeshGenerationContext','DrawVectorImage',ctx,image,pt(60,10),{unit:0,value:90},pt(2,1));
        },vectorOptions);
        const image=feathered(app.s,atlas);
        app.tick();const picture=app.picture();
        const coverage=(x,y)=>(samplePicture(picture,x,y)?.[3]||0)/.6;
        for(const [pos,target] of [[-1,255],[-.25,191],[0,128],[.25,72],[.5,16],[1.5,0]]){
            assert(Math.abs(coverage(22+pos,14.5)*255-target)<=3,[pos,coverage(22+pos,14.5),target]);
        }
        for(const [pos,target] of [[-1,1],[-.25,.75],[0,.5],[1.25,0]])
            assert(Math.abs(coverage(55.5,34+pos)-target)<.014);
        assert.equal(image.draws,undefined);
    }
});
test('arc fields cut a ring out of a triangle pair even when every corner lies outside both circles',()=>{
    const app=setup(({call,ctx})=>{
        call('MeshGenerationContext','DrawVectorImage',ctx,image,pt(0,0),{unit:0,value:0},pt(1,1));
    },vectorOptions);
    const image=runtimeVector(app.s);
    for(const vertex of image.vertices){
        const {x,y}=vertex.uv;
        vertex.position.x=x*100;vertex.position.y=y*100;
        vertex.vertexFlags=8;
        vertex.circle={x:(x-.5)*2.5,y:(y-.5)*2.5,z:(x-.5)*5,w:(y-.5)*5};
    }
    app.tick();const picture=app.picture();
    for(const [x,y,alpha] of [[50,50,0],[70,50,.3],[75,50,.6],[90,50,.3],[94,50,0],[28,28,.6],[18,18,0]]){
        const a=samplePicture(picture,x,y)?.[3]||0;
        assert(Math.abs(a-alpha)<.035,[x,y,a,alpha]);
    }
});
test('runtime vector geometry preserves Color32 tint, transform and draw order',()=>{
    const app=setup(({call,ctx})=>{
        call('MeshGenerationContext','DrawVectorImage',ctx,image,pt(3,10),{unit:0,value:0},pt(2,3));
    },vectorOptions);
    const image=runtimeVector(app.s);
    assert.equal(app.s.call(vectorImage,'get_width',image,[]),12);
    assert.equal(app.s.call(vectorImage,'get_height',image,[]),9);
    app.tick();const picture=app.picture();
    near(area(picture),648);
    assert.equal(picture.vertices.length,48);
    for(let i=8;i<picture.vertices.length;i+=12){
        near(picture.vertices[i],1);near(picture.vertices[i+1],17/255);
        near(picture.vertices[i+2],0);near(picture.vertices[i+3],.6);
    }
    assert.equal(image.draws,undefined,'generated batches are outside the serialized asset');
});
test('runtime vector images use live gradient atlas texels and invalidate on geometry replacement',()=>{
    const {s,root,tick}=setup(()=>{},vectorOptions);
    const e=s.call('UIElements.Image','.ctor',null,[]);
    Object.assign(e.style,{width:120,height:90});
    s.call('UIElements.VisualElement','Add',root,[e]);
    const image=runtimeVector(s,true);
    s.call('UIElements.Image','set_vectorImage',e,[image]);
    const mesh=()=>e.paint.nodes[0].parts[0].picture;
    tick();const a=mesh();near(area(a),10800);
    assert.equal(a.texture,':pixels:1');
    const u=[];
    for(let i=6;i<a.vertices.length;i+=12){
        u.push(a.vertices[i]);near(a.vertices[i+1],.5/3);
    }
    near(Math.min(...u),.5/32);near(Math.max(...u),31.5/32);
    tick();assert.equal(mesh(),a);
    image.indices=[0,1,2];s.call('UIElements.VisualElement','MarkDirtyRepaint',e,[]);
    tick();assert.notEqual(mesh(),a);near(area(mesh()),5400);
    image.indices=[];s.call('UIElements.VisualElement','MarkDirtyRepaint',e,[]);
    tick();assert.equal(e.paint.nodes.length,0);
});
test('save over an image allocated by the vector module replaces the native geometry and size',()=>{
    const {s}=setup(()=>{},vectorOptions);
    const image=runtimeVector(s,true);
    const p=s.call('UIElements.Painter2D','.ctor',null,[]);
    const op=(n,...a)=>s.call('UIElements.Painter2D',n,p,a);
    assert.equal(s.call(vectorImage,'get_width',image,[]),12);
    solid(op,box(-8,-4,40,30));op('SaveToVectorImage',image);
    assert.equal(s.call(vectorImage,'get_width',image,[]),40);
    assert.equal(s.call(vectorImage,'get_height',image,[]),30);
    assert.equal(image.draws.length,1);assert.equal(image.draws[0].texture,undefined);
    assert(!image.atlas&&!image.vertices);
});
test('bad vector indices, nonfinite positions and mixed paint slots fail before submission',()=>{
    for(const [edit,expected]of [
        [a=>a.indices=[0,3,4],/vector indices/],
        [a=>a.vertices[0].position.x=NaN,/vector vertex/],
        [a=>a.settings[1].location.width=33,/paint bounds/],
        [a=>a.vertices[2].settingIndex=0,/paint slot/],
        [a=>a.indices=[0,1],/vector indices/]
    ]){
        const app=setup(({call,ctx})=>{
            call('MeshGenerationContext','DrawVectorImage',ctx,image,pt(0,0),{unit:0,value:0},pt(1,1));
        },vectorOptions);
        const image=runtimeVector(app.s,true);edit(image);
        assert.throws(()=>app.tick(),expected);
    }
});

test('mapped vector fills honor transformed gradient coordinates with independent shape opacity',()=>{
    const app=setup(({call,op})=>{
        const ink=call('FillGradient','MakeLinearGradient',null,sun,sky,pt(20,0),pt(120,0),1);
        op('set_fillGradient',ink);
        const t={$type:'Matrix4x4',m00:0,m01:1/60,m03:-.5,m10:1/100,m11:0,m13:-.2};
        op('set_fillTransform',t);
        t.m01=0;
        op('set_opacity',.5);
        solid(op,box(20,30,100,60));
        op('set_fillColor',red);op('set_opacity',.25);
        solid(op,box(20,94,100,10));
    },{curves:true});
    app.tick();const p=app.picture();
    for(const x of [22,56,95])for(const y of [31,45,63,85]){
        const v=samplePicture(p,x,y);
        near(v[2],(y-30)/60);near(v[0],1-v[2]);near(v[3],.5);
    }
    near(samplePicture(p,52,98)[3],.2);
});
test('mapped radial paints address an elliptical region with Y reflected in UV space',()=>{
    const app=setup(({call,op})=>{
        const ink=call('FillGradient','MakeRadialGradient',null,sun,sky,pt(0,0),1,pt(0,.5),1);
        op('set_fillGradient',ink);
        op('set_fillTransform',{$type:'Matrix4x4',m00:1/120,m01:0,m03:0,m10:0,m11:-1/64,m13:1});
        solid(op,box(0,0,120,64));
    },{curves:true});
    app.tick();const p=app.picture();
    assert(samplePicture(p,60,48)[0]>.97);
    assert(samplePicture(p,60,16)[0]<.4);
    assert(samplePicture(p,60,1)[2]>.94);
    near(area(p),120*64);
});
test('clearing a detached painter resets opacity and removes its explicit paint transform',()=>{
    const {s}=setup(()=>{},vectorOptions);
    const p=s.call('UIElements.Painter2D','.ctor',null,[]);
    const op=(n,...a)=>s.call('UIElements.Painter2D',n,p,a);
    op('set_opacity',.35);op('set_fillTransform',{m00:-1,m11:1});op('Clear');
    assert.equal(op('get_opacity'),1);
    op('set_fillColor',red);solid(op,box(0,0,32,12));
    const a=runtimeVector(s);
    op('SaveToVectorImage',a);near(a.draws[0].vertices[11],.8);
});

test('saved vector holes and concave corners feather only exposed edges of a fill',()=>{
    for(const odd of [false,true]){
        const app=setup(({s,call,ctx})=>{
            const p=call('Painter2D','.ctor',null);
            const draw=(name,...args)=>call('Painter2D',name,p,...args);
            const asset=s.call('ScriptableObject','CreateInstance',null,[],vectorImage);
            draw('set_fillColor',sky);draw('BeginPath');
            polygon(draw,box(-8,-4,56,52));
            const cut=box(4,8,32,28);
            polygon(draw,odd?cut:cut.reverse());
            draw('Fill',+odd);
            assert.equal(draw('SaveToVectorImage',asset),1);
            near(asset.width,56);near(asset.height,52);
            draw('Dispose');
            call('MeshGenerationContext','DrawVectorImage',ctx,asset,pt(24,16),{unit:0,value:0},pt(1,1));
        },vectorOptions);
        app.tick();
        const pic=app.picture();
        const alpha=(x,y)=>samplePicture(pic,24+x,16+y)?.[3]??0;
        near(alpha(28,26),0);
        near(alpha(6,12),1);
        near(alpha(48,40),1);
        for(const [x,y]of [[12,18],[44,26],[28,12],[23,40],[56,25],[24,0]])near(alpha(x,y),.5);
        for(const [x,y]of [[12.5,18],[43.5,26],[28,12.5],[23,39.5]]){
            assert.ok(Math.abs(alpha(x,y)*255-16)<=1,x+' '+y+' '+alpha(x,y));
        }
    }
});

test('saved strokes preserve joins and cover both sides of their centre line at the draw scale',()=>{
    const app=setup(({s,call,ctx})=>{
        const p=call('Painter2D','.ctor',null);
        const draw=(name,...args)=>call('Painter2D',name,p,...args);
        const asset=s.call('ScriptableObject','CreateInstance',null,[],vectorImage);
        draw('set_lineWidth',4);draw('set_strokeColor',sky);draw('BeginPath');
        draw('MoveTo',pt(-4,12));draw('LineTo',pt(10,12));draw('LineTo',pt(22,12));
        draw('Stroke');
        assert.equal(draw('SaveToVectorImage',asset),1);
        near(asset.width,26);near(asset.height,4);draw('Dispose');
        call('MeshGenerationContext','DrawVectorImage',ctx,asset,pt(24,16),{unit:0,value:0},pt(2,2));
    },vectorOptions);
    app.tick();
    const pic=app.picture();
    const alpha=(x,y)=>samplePicture(pic,x,y)?.[3]??0;
    for(const x of [30,51.875,52.125,70]){
        near(alpha(x,20),1);
        near(alpha(x,16),.5);near(alpha(x,24),.5);
        assert.ok(alpha(x,15.75)>0&&alpha(x,15.75)<.5);
        near(alpha(x,15),0);
    }
});

test('gradient subdivision and clipping keep round stroke joins finite in a reusable image',()=>{
    const app=setup(({s,call,ctx})=>{
        const p=call('Painter2D','.ctor',null);
        const draw=(name,...args)=>call('Painter2D',name,p,...args);
        const asset=s.call('ScriptableObject','CreateInstance',null,[],vectorImage);
        draw('set_lineWidth',10);draw('set_lineCap',1);draw('set_lineJoin',2);
        draw('set_strokeFillGradient',call('FillGradient','MakeLinearGradient',null,sun,sky,
            pt(10,8),pt(16,12),2));
        draw('BeginPath');polygon(draw,box(-1,4,50,48));draw('PushClip');
        draw('BeginPath');draw('MoveTo',pt(10,8));draw('LineTo',pt(40,8));draw('LineTo',pt(40,42));
        draw('Stroke');draw('PopClip');
        assert.equal(draw('SaveToVectorImage',asset),1);
        for(const row of asset.draws){
            assert.ok(row.arcs.every(Number.isFinite));
            assert.ok(row.vertices.every(Number.isFinite));
        }
        draw('Dispose');
        call('MeshGenerationContext','DrawVectorImage',ctx,asset,pt(24,16),{unit:0,value:0},pt(1,1));
    },{...vectorOptions,curves:true});
    app.tick();
    const p=app.picture();
    assert.ok(p.vertices.length>0&&p.vertices.every(Number.isFinite));
    near(samplePicture(p,42,20)[3],1);
});
