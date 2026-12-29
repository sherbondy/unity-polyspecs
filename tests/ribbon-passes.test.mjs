import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const dir='Playground/Packages/com.polyspecs.bridge/Runtime~/';
function program(){
    const code=readFileSync(dir+'lens.js','utf8'),codec=readFileSync(dir+'codec.js','utf8');
    const body=code.slice(code.indexOf('    function lineSurface('),code.indexOf('    const noPlanes='));
    class MeshBuilder{
        constructor(fields){this.fields=fields;this.ops=0;this.v=[];this.ix=[]}
        getVerticesCount(){return this.v.length/this.fields.reduce((s,f)=>s+f.components,0)}
        getIndicesCount(){return this.ix.length}
        eraseVertices(){this.v=[]}
        eraseIndices(){this.ix=[]}
        appendVerticesInterleaved(v){this.v.push(...v)}
        appendIndices(i){this.ix.push(...i)}
        isValid(){return this.ix.every(i=>i>=0&&i<this.getVerticesCount())}
        updateMesh(){this.ops++}
        getMesh(){return this}
    }
    const source=codec.slice(codec.indexOf('function polyTangents('));
    return Function('MeshBuilder','MeshTopology','MeshIndexType','colorChanged','rgba','vec4',
        source+'\n'+body+'\nreturn lineSurface')(MeshBuilder,{}, {},()=>true,x=>x,class {});
}
function road(){
    const line={width:.35,widths:[1,1],colors:[[1,1,1,1],[1,1,1,1]],world:false,localZ:false,
        lighting:true,mapping:0,texScale:[1,1],points:[[-1,0,0],[0,0,0],[1,.5,0]],corners:3,caps:2};
    const parts=[{color:[1,0,0,1],materialId:0,lit:true,pbr:true},{color:[0,1,0,1],materialId:1,slot:1,pass:1,uv:[-1,2,.5,.5]}];
    const s=polyScene({v:1,types:{},nodes:[{id:1,kind:'LineRenderer',line,parts,materialCount:2}],lines:true,materials:true},[]);
    return {s,n:s.map[1],back:polyMath().v(0,0,-1)};
}
test('mapped line strips provide a finite orthogonal tangent after joins, mirrored UVs and material changes',()=>{
    const draw=program(),{s,n,back}=road(),item={last:[],pass:{},visual:{},variant:'mappedNormal'};
    assert.ok(draw(s,item,n,n.parts[1],back));
    const b=item.visual.mesh;
    assert.equal(b.fields.at(-1).name,'tangent');
    assert.ok(b.isValid()&&b.getVerticesCount()>10);
    for(let i=0;i<b.v.length;i+=16){
        const [x,y,z,sign]=b.v.slice(i+12,i+16);
        assert.equal(Math.abs(sign),1);
        assert.ok(Math.abs(Math.hypot(x,y,z)-1)<1e-5);
        assert.ok(Math.abs(x*b.v[i+3]+y*b.v[i+4]+z*b.v[i+5])<1e-5);
    }
    assert.ok(draw(s,item,n,n.parts[1],back));
    assert.equal(b.ops,1);
    item.variant='vertex';
    assert.ok(draw(s,item,n,n.parts[1],back));
    assert.notEqual(item.visual.mesh,b);
    assert.equal(item.visual.mesh.getVerticesCount(),b.getVerticesCount());
    assert.equal(item.visual.mesh.fields.length,4);
});
test('ribbon material reassignment resizes the pass list without duplicating logical submeshes',()=>{
    const {s,n}=road(),line=n.components.LineRenderer;
    const call=(name,...args)=>s.call('Renderer',name,line,args);
    const [a,b]=call('get_sharedMaterials');
    assert.ok(a&&b&&a!==b);
    call('set_sharedMaterials',[a,b,b]);
    assert.deepEqual(n.parts.map(p=>p.pass||0),[0,1,2]);
    assert.notEqual(n.parts[1],n.parts[2]);
    call('set_sharedMaterials',[b]);
    assert.equal(n.parts.length,1);
    assert.equal(call('get_sharedMaterial')===b,true);
    call('set_sharedMaterials',[b,null,a]);
    assert.equal(n.parts[1].materialMissing,true);
    assert.equal(n.parts[2].material===a,true);
    assert.equal(n.parts[2].pass,2);
});

test('each line material resolves its own graph and releases old inputs after reordering',()=>{
    const line={width:.25,world:true,points:[[0,0,0],[1,1,0]],colors:[[1,1,1,1],[1,1,1,1]],widths:[1,1]};
    const parts=[{color:[1,0,0,1],materialId:0},{slot:1,pass:1,color:[0,1,0,1],materialId:1}];
    const paints=parts.map((p,i)=>({...p,shader:i?'Foam':'Ink'}));
    const s=polyScene({v:1,nodes:[{id:1,kind:'LineRenderer',line,parts,materialCount:2}],lines:true,paints,
        spriteShaders:{Foam:{batch:{shader:'foam',readsBackdrop:true}},Ink:{batch:{shader:'ink'}}}},[]);
    const n=s.map[1],a=n.parts[0].material,b=n.parts[1].material;
    assert.deepEqual(n.parts.map(p=>p.view.shader),['ink','foam']);
    s.call('Renderer','set_sharedMaterials',n.components.LineRenderer,[[b,a,b]]);
    assert.deepEqual(n.parts.map(p=>p.view.shader),['foam','ink','foam']);
    assert.equal(b.users.size,2);
    s.call('Renderer','set_sharedMaterials',n.components.LineRenderer,[[a]]);
    assert.equal(b.users.size,0);
    assert.equal(n.parts[0].view.shader,'ink');
});

test('Static trails offset live UVs by travelled distance while baking from the head',()=>{
    const line={width:.25,world:true,mapping:4,points:[],colors:[[1,1,1,1],[1,1,1,1]],widths:[1,1],
        trail:{emitting:true,time:4,minVertexDistance:20}};
    const s=polyScene({v:1,nodes:[{id:1,kind:'TrailRenderer',p:[4,0,0],line,parts:[{color:[1,1,1,1]}]}],
        lines:true,trails:true},[]);
    const {v}=polyMath(),n=s.map[1];
    const command=(name,...args)=>s.trails.call(n,name,args);
    function sample(){
        s.trails.refresh(n);
        const data=s.lines.geometry(n,v(0,0,-1));
        return Array.from(data.vertices).filter((_,i)=>i%24===6);
    }
    command('Clear');
    for(let i=0;i<3;i++){s.time.time=i;command('AddPosition',v(i,0,0))}
    const first=sample().slice(1);
    assert.equal(first.length,3);
    assert.equal(Math.abs(first[1]-first[0]),1);
    // Distances follow edits to an interior point without changing the
    // head's accumulated offset. BakeMesh starts its own unwrap at zero.
    command('SetPosition',1,v(1,.75,0));
    assert.deepEqual(sample().slice(1),[-2,-.75,.5]);
    const g=s.lines.geometry(n,v(0,0,-1),null,s.world(n),true);
    assert.deepEqual(Array.from(g.vertices).filter((_,i)=>i%24===6),[0,2,3.25,4.5]);
    command('SetPosition',1,v(1,0,0));
    assert.deepEqual(sample().slice(1),first);
    s.time.time=3;
    command('AddPosition',v(3,0,0));
    assert.deepEqual(sample().slice(2),first);
    s.time.time=4.5;
    assert.deepEqual(sample().slice(2),[first[0],first[1],(first[1]+first[2])*.5]);
    s.time.time=5.5;
    assert.equal(sample()[2],first[0]);
    command('set_textureScale',{x:2,y:1});
    assert.equal(sample()[2],first[0]*2);
    command('set_textureMode',1);
    assert.equal(sample()[2],4);
});

test('Baked strip caps and join fans use the local sweep even where every vertex has the same U',()=>{
    const {s,n,back}=road(),{v}=polyMath(),l=n.line;
    l.width=.6;
    l.points=[v(-2,1,0),v(0,1.375,0),v(2,1,0)];
    const frame=()=>s.lines.geometry(n,back,null,s.world(n),true,v(0,0,-5.7)).tangents;
    const near=(p,x,y)=>assert.ok(Math.hypot(p.x-x,p.y-y,p.z)<1e-6);
    let t=frame();
    assert.equal(t.length,22);
    for(let i=0;i<7;i++)near(t[i],.982872,.184289);
    near(t[7],.589723,.110573);
    near(t[9],.598855,.037046);
    for(let i=15;i<22;i++)near(t[i],.982872,-.184289);
    l.points[1]=v(.2,1.5,.5);
    t=frame();
    near(t[0],.985270,.171003);
    near(t[21],.978908,-.204301);
    l.localZ=true;
    near(frame()[0],.975133,.221621);
});

test('Distance UVs are measured before nonuniform renderer scaling in both the fast strip and the joined path',()=>{
    const {s,n,back}=road(),{v}=polyMath(),l=n.line;
    n.s=v(3,2,4);
    l.mapping=1;l.caps=l.corners=0;
    l.points=[v(0,0,0),v(1,0,0)];
    const u=()=>Array.from(s.lines.geometry(n,back,null,s.world(n),true).vertices).filter((_,i)=>i%24===6);
    assert.deepEqual(u(),[0,1]);
    l.points.push(v(1,2,0));
    assert.deepEqual(u(),[0,1,3]);
    l.texScale=[.25,1];
    assert.deepEqual(u(),[0,.25,.75]);
    l.world=true;
    assert.deepEqual(u(),[0,.25,.75]);
});

test('Opaque strip submissions group like materials and preserve explicit queues, transparent order and shared slots',()=>{
    const frame=readFileSync(dir+'lens.js','utf8');
    const order=Function(frame.slice(frame.indexOf('    function drawOrder('),frame.indexOf('    function batches('))+'\nreturn surfaceOrder;')();
    const parts=[1,3,1,2].map((id,pass)=>({materialId:id,pass}));
    const n={drawOrder:30,line:{},parts};
    const items=parts.map(()=>({changes:0,visual:{setRenderOrder(x){this.rank=x}}}));
    const inspect=()=>parts.map((p,i)=>{
        const item=items[i];order(item,n,p,false,i);return item.visual.rank;
    });
    assert.deepEqual(inspect(),[32,30,33,31]);
    parts[1].customQueue=20;
    assert.deepEqual(inspect(),[31,50,32,30]);
    for(const p of parts){p.transparent=true;p.customQueue=1000}
    assert.deepEqual(inspect(),[1030,1031,1032,1033]);
    assert.deepEqual(parts.map(p=>p.materialId),[1,3,1,2]);
});
