// Rerun the portable solver on the exact Unity query inputs. Publish
// aggregate errors only. A match on hit identity says nothing about normals.
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {matchingEditor} from './unity-version.mjs';
import {polyMath,play,loadExample} from './runtime.mjs';

const {vec,v2,q,add,sub,len,dot,clamp}=polyMath();
const read=key=>JSON.parse(readFileSync(new URL('../Validation/Fixtures/'+key+'/reference.json',import.meta.url),'utf8'));
const count=()=>({samples:0,matches:0,hits:0,distancesWithin1mm:0,maxDistanceErrorMm:0,pointsWithin5mm:0,normalsWithin3deg:0,matchingTriangles:0});
function comparison(got,want,row){
    row.samples++;
    if((got?.collider?.$node.name??null)!==(want?.label??null))return;
    row.matches++;
    if(!want)return;
    row.hits++;
    const error=1000*Math.abs(got.distance-want.distance);
    row.maxDistanceErrorMm=Math.max(row.maxDistanceErrorMm,error);
    if(error<=1)row.distancesWithin1mm++;
    if(len(sub(got.point,vec(want.point)))<=.005)row.pointsWithin5mm++;
    if(dot(got.normal,vec(want.normal))>=Math.cos(Math.PI/60))row.normalsWithin3deg++;
    if('matchingTriangles' in row&&got.triangleIndex===(want.triangle??want.tri))row.matchingTriangles++;
}
function queryScene(name,native){
    const scene=loadExample('../Validation/Fixtures/'+name);
    if(native)scene.doc.world3D??={};
    return play(null,new Map(),{native},scene);
}
export function casts(native){
    const {state:s}=queryScene('sweeps',native);
    try{return sweptQueries(s)}
    finally{s.physics.world3D?.close()}
}
function sweptQueries(s){
    const sweeps=read('sweeps');
    const H=s.physics.sweeps;
    const result={sphere:count(),capsule:count(),box:count()};
    for(const r of sweeps.rows){
        const o=vec(r.o),d=vec(r.d),t=vec(r.delta);
        const shapes={
            sphere:H.capsule(o,o,r.radius),
            capsule:H.capsule(sub(o,t),add(o,t),r.radius),
            box:H.box(o,vec(r.half),vec(r.q))
        };
        for(const key of Object.keys(shapes))comparison(H.cast(shapes[key],d,4,1<<26)[0],r[key],result[key]);
    }
    return result;
}
export function surfaces(native){
    const app=queryScene('surfaces',native);
    try{return surfaceQueries(app)}
    finally{app.state.physics.world3D?.close()}
}
function surfaceQueries(app){
    const {rows,queries}=read('surfaces');
    const s=app.state,P=s.physics,probe=app.script('SurfaceProbe');
    const ray=count(),mask=1<<27;
    for(const {o,d,hit,label,reverse} of rows){
        s.doc.queriesHitBackfaces=reverse;
        comparison(P.raycast({origin:vec(o),direction:vec(d)},5,mask),hit&&{...hit,label},ray);
    }
    s.doc.queriesHitBackfaces=false;
    const box=s.find('Test box').shapes[0].component;
    const query=()=>({samples:0,matches:0}),contact=()=>({...query(),hits:0,maxDepthErrorMm:0,maxAngleErrorDegrees:0,within2mmAnd3deg:0});
    const overlaps={sphere:query(),capsule:query(),box:query()};
    const penetration={sphere:contact(),box:contact()};
    for(const r of queries){
        const n=s.find(r.label),b=P.shape(n,n.shapes[0]),p=vec(r.p);
        const shapes=[
            ['sphere',P.overlap(p,.1,mask),r.sphere],
            ['capsule',P.overlapCapsule(vec(r.s1),vec(r.s2),.08,mask),r.capsule],
            ['box',P.overlap(p,vec(r.half),mask,0,false,-Infinity,Infinity,vec(r.rot)),r.obb]
        ];
        for(const [key,items,active] of shapes){
            overlaps[key].samples++;
            if(active?items.length===1&&items[0].$node===n:!items.length)overlaps[key].matches++;
        }
        for(const [key,other,active,depth,normal] of [
            ['sphere',P.placed(probe.ball,p,q()),r.contact,r.gap,r.normal],
            ['box',P.placed(box,p,vec(r.rot)),r.touch,r.g2,r.n2]
        ]){
            const hit=P.penetration(other,b);
            const row=penetration[key];row.samples++;
            if(!!hit!==active)continue;
            row.matches++;
            if(!active)continue;
            row.hits++;
            const error=Math.abs(hit.penetration-depth)*1000;
            const angle=Math.acos(clamp(dot(hit.normal,vec(normal)),-1,1))*180/Math.PI;
            row.maxDepthErrorMm=Math.max(row.maxDepthErrorMm,error);
            row.maxAngleErrorDegrees=Math.max(row.maxAngleErrorDegrees,angle);
            if(error<=2&&angle<=3)row.within2mmAnd3deg++;
        }
    }
    return {ray,overlaps,penetration};
}
export function* castRows2D(ref=read('slides'),app=play('../Validation/Fixtures/slides')){
    const s=app.state;
    const cast=(name,args)=>s.call('Physics2D',name,null,args);
    for(const r of ref.rows){
        const p=vec(r.p),dir=vec(r.direction),size=vec(r.size);
        const queries={
            circle:cast('CircleCast',[p,r.radius,dir,5,1<<27]),
            box:cast('BoxCast',[p,size,r.angle,dir,5,1<<27]),
            capsule:cast('CapsuleCast',[p,size,0,r.angle,dir,5,1<<27])
        };
        yield {r,queries};
    }
}
function planarCasts(){
    const ref=read('slides'),app=play('../Validation/Fixtures/slides'),s=app.state;
    const result={circle:count(),box:count(),capsule:count()};
    for(const row of Object.values(result)){delete row.matchingTriangles;row.centresWithin3mm=0}
    for(const {r,queries} of castRows2D(ref,app)){
        for(const [key,h] of Object.entries(queries)){
            const want=r[key],row=result[key];
            comparison(h,want,row);
            if(want&&h.collider?.$node.name===want.label&&len(sub(h.centroid,vec(want.center)))<.003)row.centresWithin3mm++;
        }
    }
    const mover=app.script('SlideProbe').mover,Q=s.queries2D;
    const slides={samples:0,within1mm:0,sameIterations:0,maxPositionErrorMm:0};
    for(const r of ref.slides){
        const out=Q.slide(mover,vec(r.velocity),1,{...Q.movement(),surfaceAnchor:v2(),gravity:v2(),surfaceSlideAngle:r.surfaceSlideAngle,useNoMove:1});
        const error=1000*len(sub(out.position,vec(r.pos)));
        slides.samples++;
        slides.maxPositionErrorMm=Math.max(error,slides.maxPositionErrorMm);
        if(error<=1)slides.within1mm++;
        if(out.iterationsUsed===r.iterationsUsed)slides.sameIterations++;
    }
    return {casts2D:result,slides};
}
function poses(key){
    const ref=read(key),app=play('../Validation/Fixtures/'+key),s=app.state;
    const nodes=ref.names.map(name=>s.find(name));
    const result={bodies:nodes.length,steps:ref.rows.length,samples:0,within1mmAnd1deg:0,maxPositionErrorMm:0,maxAngleErrorDegrees:0};
    for(const row of ref.rows){
        app.tick(1,row.step===1?.0001:.02);
        for(let i=0;i<nodes.length;i++){
            const n=nodes[i],p=s.world(n).p,[x,y,angle]=row.poses[i];
            const error=Math.hypot(p.x-x,p.y-y)*1000;
            const turn=Math.abs((((n.body.angle||0)-angle+180)%360+360)%360-180);
            result.samples++;
            if(error<=1&&turn<=1)result.within1mmAnd1deg++;
            result.maxPositionErrorMm=Math.max(error,result.maxPositionErrorMm);
            result.maxAngleErrorDegrees=Math.max(turn,result.maxAngleErrorDegrees);
        }
    }
    return result;
}
// Initial numeric captures predate the version field. Use their recorded
// Editor only for the original files. A new capture must identify itself.
const origins=JSON.parse(readFileSync(new URL('../Validation/physics-origins.json',import.meta.url)));
function captureEditor(key){
    const bytes=readFileSync(new URL('../Validation/Fixtures/'+key+'/reference.json',import.meta.url));
    const capture=JSON.parse(bytes);
    if(Object.hasOwn(capture,'unity'))return {unity:capture.unity};
    const entry=origins[key];
    if(!entry||entry.sha256!==createHash('sha256').update(bytes).digest('hex'))
        throw Error('Recapture '+key+' with its Unity version');
    return entry;
}
export function comparisonReport(){
    const unity=matchingEditor(['joints','slides','sweeps','surfaces','effectors'].map(captureEditor));
    const report={source:'Unity '+unity+' Edit Mode and offline PolySpecs runtime',units:'millimetres and degrees',
        scope:'Synthetic surfaces, hulls, primitives and 2D mechanisms. Matches compare target or absence. Numeric errors use matched hits only.',
        ...surfaces(),sweeps:casts(),...planarCasts(),joints:poses('joints'),effectors:poses('effectors')};
    return JSON.parse(JSON.stringify(report,(_,v)=>typeof v==='number'?Number(v.toFixed(4)):v));
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
    const data=JSON.stringify(comparisonReport(),null,2)+'\n';
    if(process.argv.includes('--write'))writeFileSync(new URL('../Validation/physics.json',import.meta.url),data);
    else process.stdout.write(data);
}
