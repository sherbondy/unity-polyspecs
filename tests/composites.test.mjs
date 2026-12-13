import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath,polyContourUnion} from '../tools/runtime.mjs';

const fixture=()=>play('../Validation/Fixtures/composite');
const expected=JSON.parse(readFileSync('Validation/Fixtures/composite/reference.json'));
const {v}=polyMath();
const square=(x,y,w=1)=>[x,y,x+w,y,x+w,y+w,x,y+w];

test('CompositeCollider2D matches 14 edited Unity snapshots and 2002 point queries',()=>{
    for(const hz of [15,30,60,90,120]){
        const app=fixture();
        app.tick(2,1/hz);
        const p=app.script('CompositeProbe');
        for(const [key,value] of Object.entries(expected)){
            if(Array.isArray(value))assert.deepEqual(Array.from(p[key]),value,key+' at '+hz);
            else assert.equal(p[key],+value,key);
        }
    }
});

test('Clones have independent bindings, even with a pending manual rebuild',()=>{
    const app=fixture();app.tick(2);
    const s=app.state,p=app.script('CompositeProbe'),c=p.outline;
    s.call(c.$type,'set_generationType',c,[1]);
    s.call(p.map.$type,'ClearAllTiles',p.map,[]);app.tick();
    assert.equal(c.shape.paths.length,1);
    const clone=s.duplicate(c.$node,[]);
    const copy=s.component(clone,'CompositeCollider2D'),wall=s.component(clone,'Tilemaps.TilemapCollider2D');
    assert.equal(s.call('Collider2D','get_composite',wall,[]),copy);
    s.call(copy.$type,'GenerateGeometry',copy,[]);
    assert.equal(copy.shape.paths.length,0);
    assert.equal(c.shape.paths.length,1);
    s.call(c.$type,'GenerateGeometry',c,[]);
    assert.equal(c.shape.paths.length,0);
    s.call(copy.$type,'set_generationType',copy,[0]);
    s.call(p.map.$type,'SetTile',clone.tilemap,[v(4,-3),p.tile]);app.tick();
    assert.equal(copy.shape.paths.length,1);
    assert.equal(c.shape.paths.length,0);
    s.dispose(clone);app.tick();
    assert.equal(c.shape.paths.length,0);
});

test('Contour sweep removes seams, preserves holes and separates touching corners',()=>{
    const cells=[];
    for(let y=0;y<48;y++)for(let x=0;x<80;x++)if(x!==33||y!==25)cells.push(square(x,y));
    cells.push(square(80,48));
    const {paths,pieces}=polyContourUnion([{op:1,paths:cells}]);
    assert.equal(paths.length,3);assert.equal(pieces.length,5);
    for(const p of paths)assert.equal(p.length,8);
    const area=p=>p.reduce((sum,x,i)=>i%2?sum:sum+x*p[(i+3)%p.length]-p[i+1]*p[(i+2)%p.length],0)*.5;
    assert.equal(paths.reduce((x,p)=>x+area(p),0),80*48);
    assert.equal(pieces.reduce((x,p)=>x+area(p),0),80*48);
});

function inside(p,x,y){
    let hit=false;
    for(let j=0,k=p.length-2;j<p.length;k=j,j+=2){
        if((p[j+1]>y)!==(p[k+1]>y)&&p[j]+(p[k]-p[j])*(y-p[j+1])/(p[k+1]-p[j+1])>x)hit=!hit;
    }
    return hit;
}
test('Rotated intersections, merge, difference and flip agree with an independent point-in-polygon test',()=>{
    let seed=756;
    const random=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
    function rectangle(){
        const cx=random()*2-1,cy=random()*2-1,angle=random()*Math.PI;
        const u=Math.cos(angle),w=Math.sin(angle),ring=[];
        for(const [x,y] of [[-.6,-.45],[.6,-.45],[.6,.45],[-.6,.45]])ring.push(cx+u*x-w*y,cy+w*x+u*y);
        return ring;
    }
    for(let i=0;i<1000;i++){
        const a=rectangle(),b=rectangle(),op=1+i%4;
        const {paths,pieces}=polyContourUnion([{op:1,paths:[a]},{op,paths:[b]}]);
        for(const p of pieces)assert(p.length<=16&&p.length>=6&&p.every(Number.isFinite));
        for(let j=0;j<180;j++){
            const x=random()*3-1.5,y=random()*3-1.5,A=inside(a,x,y),B=inside(b,x,y);
            const target=[false,A||B,A&&B,A&&!B,A!==B][op];
            assert.equal(pieces.some(p=>inside(p,x,y)),target);
            assert.equal(paths.filter(p=>inside(p,x,y)).length%2,+target);
        }
    }
});

test('Welding a sub-pixel crack preserves diagonal triangulation and a continuous grid seam',()=>{
    const a=square(0,0),below=[1,0,2,0,2,.999999046,1,1];
    const diagonal=[[0,1,1,1,.484375,1.515625],[0,1,.484375,1.515625,0,2],
        [.484375,1.515625,1,1,1,2],[0,2,.484375,1.515625,1,2]];
    const r=polyContourUnion([{op:1,paths:[a,below,square(1,1),...diagonal]}],.00005,.0005);
    assert.equal(r.paths.length,1);
    assert.equal(r.paths[0].length,8);
});
