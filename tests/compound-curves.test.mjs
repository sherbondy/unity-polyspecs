import test from 'node:test';
import assert from 'node:assert/strict';
import {play,loadExample,polyContourUnion} from '../tools/runtime.mjs';
import {readFileSync} from 'node:fs';

function stage({axis,x,y,sx,sy,angle,minimum,shared,mirror,operation,outlines,offset=0}){
    const {doc,program}=loadExample('../Validation/Fixtures/composite');
    const body=doc.nodes.find(n=>n.id===3);
    const q=angle=>[0,0,Math.sin(angle*Math.PI/360),Math.cos(angle*Math.PI/360)];
    const dst={...body.shapes[2],paths:[],pieces:[],center:[.1,-.35,0],lines:outlines,closed:outlines,
        vertexDistance:minimum,offsetDistance:offset,generationType:1};
    const source={...body.shapes[1],enabled:true,merged:true};
    const ball={...source,kind:axis<0?'CircleCollider2D':'CapsuleCollider2D',size:[x,y,1],center:[-.25,.125,0],
        compositeOperation:operation||1,compositeOrder:1,...(axis<0?{sphere:true}:{capsule:axis})};
    const root={id:3,parent:0,name:'Body',active:true,p:[2,-3,0],q:q(25),
        s:shared?[sx,sy,1]:mirror?[-1.5,2,1]:[1,1,1],shapes:[dst],body:body.body};
    if(operation)root.shapes.push({...source,center:[0,0,0],size:[1,1.5,1],compositeOrder:-1,compositeOperation:1});
    doc.nodes=[doc.nodes[0],root];
    if(shared)root.shapes.push(ball);
    else doc.nodes.push({id:4,parent:3,name:'Source',active:true,p:[.3,-.1,0],q:q(angle),s:[sx,sy,1],shapes:[ball]});
    const {state:s}=play(null,new Map(),{},{doc,program});
    const comp=s.component(s.map[3],'CompositeCollider2D'),input=s.component(s.map[shared?3:4],ball.kind);
    const call=(item,key,...args)=>s.call(item.$type,key,item,args);
    call(comp,'GenerateGeometry');
    return {paths:comp.shape.paths,s,comp,input,call};
}
function distance(a,b){
    if(!a.length||!b.length)return a.length!==b.length?Infinity:0;
    let peak=0;
    for(const p of a)for(let i=0;i<p.length;i+=2){
        let best=Infinity;
        for(const ring of b)for(let j=0,k=ring.length-2;j<ring.length;k=j,j+=2){
            const dx=ring[j]-ring[k],dy=ring[j+1]-ring[k+1],x=p[i]-ring[k],y=p[i+1]-ring[k+1];
            const u=Math.max(0,Math.min(1,(x*dx+y*dy)/(dx*dx+dy*dy||1)));
            best=Math.min(best,Math.hypot(x-u*dx,y-u*dy));
        }
        peak=Math.max(best,peak);
    }
    return peak;
}
const rows=JSON.parse(readFileSync('Validation/Fixtures/compound-curves.json')).rows;
function contains(paths,x,y){
    let hit=false;
    for(const p of paths)for(let j=0,k=p.length-2;j<p.length;k=j,j+=2){
        if((p[j+1]>y)!==(p[k+1]>y)&&p[j]+(y-p[j+1])*(p[k]-p[j])/(p[k+1]-p[j+1])>x)hit=!hit;
    }
    return hit;
}

test('Circle and capsule composites follow the Unity 6.7 boundaries through scale, mirroring, rotation and four Boolean operations',()=>{
    assert.equal(rows.length,46);
    let probes=0;
    const t=25*Math.PI/180,c=Math.cos(t),s=Math.sin(t);
    for(const [i,r] of rows.entries()){
        const {paths,comp,call}=stage(r);
        assert.equal(call(comp,'get_pathCount'),r.paths.length,'path count '+i);
        const error=Math.max(distance(paths,r.paths),distance(r.paths,paths));
        // A capsule squeezed shorter than its diameter has two cap centers
        // only 0.1 mm apart. Their normalized axis is sensitive to float precision.
        const squeezed=r.axis===1?r.y*Math.abs(r.sy)<r.x*Math.abs(r.sx):r.axis===0&&r.x*Math.abs(r.sx)<r.y*Math.abs(r.sy);
        const limit=squeezed?.0005:.00001;
        assert.ok(error<=limit,`${i} boundary ${error} m`);
        if(r.outlines)continue;
        for(let a=-7;a<=7;a++)for(let b=-7;b<=7;b++){
            const x=a*.193+.037,y=b*.214+.051;
            const wp={x:2+c*x-s*y,y:-3+s*x+c*y,z:0};
            assert.equal(!!call(comp,'OverlapPoint',wp),contains(r.paths,x,y),`${i} probe ${a},${b}`);
            probes++;
        }
    }
    assert.equal(probes,9675);
});

test('Composite updates use radius, capsule direction and enabled state, respecting manual generation',()=>{
    for(const axis of [-1,0,1]){
        const r=rows.find(q=>q.axis===axis&&!q.shared&&q.angle===0&&(q.x!==q.y||axis===-1));
        const {paths,comp,input,call}=stage(r);
        const key=axis<0?'set_radius':'set_direction';
        call(input,key,axis<0?.375:axis);
        assert.equal(comp.shape.paths,paths);
        call(comp,'GenerateGeometry');
        assert.ok(distance(paths,comp.shape.paths)>.05);
        call(comp,'set_generationType',0);
        call(input,key,axis<0?.5:1-axis);
        assert.deepEqual(comp.shape.paths,paths);
        call(input,'set_enabled',false);
        assert.equal(call(comp,'get_pathCount'),0);
        call(input,'set_enabled',true);
        assert.deepEqual(comp.shape.paths,paths);
    }
});

test('Rigid motion keeps contact geometry, edits anywhere on the source path invalidate it',()=>{
    const r=rows.find(q=>q.axis===1&&!q.shared&&q.angle===0&&q.y>q.x);
    const {comp,input,call,s}=stage(r);
    const root=comp.$node,child=input.$node;
    const pivot={id:5,parent:root.id,p:{x:0,y:0,z:0},q:{x:0,y:0,z:0,w:1},s:{x:1,y:1,z:1},active:true};
    s.map[5]=pivot;
    child.parent=5;
    call(comp,'set_generationType',0);
    const path=comp.shape.paths,pieces=comp.shape.pieces;
    assert.ok(path.length&&pieces.length);
    for(let j=0;j<120;j++){
        root.p.x+=.3;root.p.y-=.01*j;
        root.q.z=Math.sin(j*.013);root.q.w=Math.cos(j*.013);
        s.composites.tick();
        assert.equal(comp.shape.paths,path);
        assert.equal(comp.shape.pieces,pieces);
    }
    const check=edit=>{
        const last=comp.shape.paths;
        edit();s.composites.tick();
        const actual=comp.shape.paths;
        assert.notEqual(actual,last);
        call(comp,'GenerateGeometry');
        assert.deepEqual(comp.shape.paths,actual);
        return distance(last,actual);
    };
    assert.ok(check(()=>pivot.p.y+=.4)>.1);
    assert.ok(check(()=>pivot.s.x=-1.2)>.1);
    assert.ok(check(()=>{child.q.z=.6;child.q.w=.8})>.01);
    assert.ok(check(()=>child.p.x+=.5)>.1);
    assert.ok(check(()=>child.parent=root.id)>.1);
    assert.ok(check(()=>root.s.y*=1.5)>.05);
    pivot.parent=0;root.parent=pivot.id;
    check(()=>pivot.s.y=2.5);
    assert.ok(check(()=>{root.q.z=0;root.q.w=1})>.01);
});

test('Flip keeps the Unity path count at 1620 translated crossings, including rotated boxes and circles',()=>{
    const {offsets,rows}=JSON.parse(readFileSync('Validation/Fixtures/compound-outlines.json'));
    const first={op:1,paths:[[1,1,-1,1,-1,-1,1,-1]]};
    assert.equal(rows.length,20);
    assert.equal(offsets.length,9);
    for(const {scale,angle,counts} of rows){
        const turn=angle*Math.PI/180,c=Math.cos(turn)*scale,s=Math.sin(turn)*scale;
        const second=[];
        if(angle<0){
            for(let i=0;i<60;i++){
                second.push(scale*Math.cos(i*Math.PI/30),scale*Math.sin(i*Math.PI/30));
            }
        }else{
            for(const [u,v] of [[1,.75],[-1,.75],[-1,-.75],[1,-.75]])second.push(u*c-v*s,u*s+v*c);
        }
        const actual=offsets.map(y=>offsets.map(x=>{
            const ring=second.map((v,i)=>v+(i%2?y:x));
            return polyContourUnion([first,{op:4,paths:[ring]}],0,angle<0?0:.0005).paths.length;
        }).join(''));
        assert.deepEqual(actual,counts,`angle ${angle}, scale ${scale}`);
    }
});

const cases=[
    ['curves',46,43,.00042],['mixed',46,46,.000011],
    ['sizing',333,333,.000002],['threshold',64,64,.000051]
];
for(const [group,total,soloMinimum,bound] of cases){
    test('Compare generated paths and cooked contacts with the Editor · '+group,t=>{
        const capture=JSON.parse(readFileSync('Validation/Fixtures/compound-'+group+'.json'));
        assert.equal(capture.unity,'6000.7.1f1');
        assert.equal(capture.rows.length,total);
        let shapes=0,indexed=0,near=0,contacts=0,unchanged=0,worst=0,contactWorst=0;
        for(const [index,r] of capture.rows.entries()){
            const {paths,comp,call}=stage(r),pieces=comp.shape.pieces;
            assert.equal(call(comp,'get_pathCount'),r.paths.length,'path count '+index);
            const shapeCount=call(comp,'get_shapeCount');
            assert.equal(shapeCount,pieces.length);
            assert.equal(r.shapeCount,r.pieces.length);
            if(shapeCount===r.shapeCount)shapes++;
            if(r.operation||shapeCount===r.shapeCount)unchanged++;
            const error=Math.max(distance(paths,r.paths),distance(r.paths,paths));
            assert.ok(error<=bound,`boundary ${index} · ${error} m`);
            worst=Math.max(worst,error);
            if(error<=1e-5)near++;
            if(paths.every((p,j)=>p.length===r.paths[j].length&&p.every((v,k)=>Math.abs(v-r.paths[j][k])<=1e-5)))indexed++;
            // Test the cooked pieces separately. Unity can keep a visible
            // path after all its contact vertices have been welded away.
            const gap=Math.max(distance(pieces,r.pieces),distance(r.pieces,pieces));
            assert.ok(gap<=.005,`contact vertex ${index} · ${gap} m`);
            if(gap<=1e-5)contacts++;
            contactWorst=Math.max(contactWorst,gap);
            if(!r.outlines)for(const piece of pieces){
                const n=piece.length;
                assert.ok(n>=6&&n<=16&&n%2===0,'Box2D vertex limit');
                assert.ok(piece.every(Number.isFinite),'finite contact vertices');
                for(let j=0;j<n;j+=2){
                    const i=(j+n-2)%n,k=(j+2)%n,x=piece[j],y=piece[j+1];
                    const turn=(x-piece[i])*(piece[k+1]-y)-(y-piece[i+1])*(piece[k]-x);
                    assert.ok(turn>=-1e-8,'convex piece '+index);
                }
            }
        }
        t.diagnostic(JSON.stringify({total,shapes,near,indexed,contacts,
            maxPathUm:Math.ceil(worst*1e6),maxContactUm:Math.ceil(contactWorst*1e6)}));
        // Keep the exact counts and strict 10 µm checks visible. Piece
        // partitioning, path order and very small corners can still differ.
        assert.ok(unchanged>=soloMinimum,'single-source contact count');
        assert.ok(shapes>={curves:36,mixed:38,sizing:333,threshold:64}[group]);
        assert.ok(near>={curves:36,mixed:45,sizing:333,threshold:62}[group]);
        assert.ok(indexed>={curves:21,mixed:35,sizing:308,threshold:62}[group]);
        assert.ok(contacts>={curves:39,mixed:42,sizing:320,threshold:56}[group]);
    });
}
