import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath} from '../tools/runtime.mjs';

const demo='../Validation/Fixtures/planes';
const ref=JSON.parse(readFileSync('Validation/Fixtures/planes/reference.json','utf8'));
const {v}=polyMath();

test('C# queries span PhysicsScene2D, mask and buffer overloads, hit value copies and compound shapes',()=>{
    const a=play(demo);
    a.tick(2,.02);
    assert.equal(a.script('PlaneRayProbe').checks,19);
    assert.deepEqual(a.messages,[['depth.result','19']]);
    assert.deepEqual(a.logs,[]);
});

test('517 3D rays through Unity 2D colliders retain Z distance, projected centroid and normal',()=>{
    const s=play(demo).state,world=s.call('Physics2D','get_defaultPhysicsScene',null,[]);
    assert.equal(ref.rays.length,517);
    let total=0;
    const hits=[];
    for(const [i,row] of ref.rays.entries()){
        const ray={origin:v(...row.p),direction:v(...row.d)},limit=row.max<0?Infinity:row.max;
        const count=s.call('PhysicsScene2D','GetRayIntersection',world,[ray,limit,hits,row.mask],null,null,1);
        assert.equal(count,row.hits.length,'ray '+i);
        assert.equal(hits.length,count);
        const all=s.call('Physics2D','GetRayIntersectionAll',null,[ray,limit,row.mask]);
        assert.equal(all.length,count);
        for(const [j,h] of hits.entries()){
            total++;
            const [name,...expected]=row.hits[j];
            assert.equal(h.collider.$node.name,name);
            assert.equal(h.collider,all[j].collider);
            const values=[h.distance,h.fraction,h.normal.x,h.normal.y,h.point.x,h.point.y,h.centroid.x,h.centroid.y];
            for(const [k,x] of values.entries())assert(Math.abs(x-expected[k])<1e-5,'ray '+i+' value '+k);
        }
    }
    assert.equal(total,92);
    s.call('Physics2D','set_queriesStartInColliders',null,[0]);
    const ray={origin:v(1),direction:v(0,0,1)};
    assert.equal(s.call('Physics2D','GetRayIntersectionAll',null,[ray,6,-1]).length,2);
});

test('20 Unity bounds in body and world space cover radii, compound offsets and world depth',()=>{
    const s=play(demo).state;
    assert.equal(ref.boxes.length,20);
    const list=[];
    for(const [name,type,radii,world,n,...expected] of ref.boxes){
        const item=s.component(s.find(name),type);
        const b=s.call('Collider2D','GetShapeBounds',item,[list,radii,world]);
        assert.equal(list.length,n);
        const values=[b.center.x,b.center.y,b.center.z,b.size.x,b.size.y,b.size.z];
        for(const [i,x] of values.entries())assert(Math.abs(x-expected[i])<1e-5,name+' '+type+' '+i);
    }
});
