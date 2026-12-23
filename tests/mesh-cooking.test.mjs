import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createRequire} from 'node:module';
import {play,polyMath} from '../tools/runtime.mjs';

const {v}=polyMath();
const pkg=name=>'../Validation/Fixtures/'+name;
const facts=name=>JSON.parse(readFileSync('Validation/Fixtures/'+name+'/reference.json'));
const physics=resolve('.work/ps-physics/host/world_driver.node');
const nav=resolve(process.env.POLYSPECS_NAV_DRIVER||'.work/nav-sdk/host/nav_driver.node');
const require=createRequire(import.meta.url);
const driver=existsSync(physics)?require(physics):null;
const withDriver={skip:!driver&&'Build the host PhysX replay driver'};
const both={skip:(!driver||!existsSync(nav))&&'Build both native host drivers'};
const near=(x,y,t=1e-5)=>assert(Math.abs(x-y)<=t,x+' vs '+y);
function measure(native){
    const a=play(pkg('granite'),new Map(),{native});
    const p=a.script('GraniteProbe');
    const ref=facts('granite');
    assert.equal(ref.initial,18);assert.equal(ref.checks,116);
    assert.equal(ref.samples.length,90);
    try{
        // Start with the bridge's startup fixed step at t=0.
        for(let i=0;i<90;i++){
            a.tick(1,i===0?.001:.02);
            assert.equal(p.step,i+1);
            if(native)near(p.ball.$node.p.y,ref.samples[i]);
        }
        near(p.ball.$node.p.y,.35);
        assert.equal(p.checks,116);assert.equal(p.moves,16);
        near(p.error,0);
        assert.equal(p.bumper.shape.empty,true);
        assert.equal(p.extra.shape.cooked.users.size,1);
        assert.deepEqual(a.logs,[]);
    }finally{a.state.physics.world3D?.close()}
}
test('Portable MeshCollider changes preserve authored IDs, UVs, convexity and shared copies',()=>measure(null));
test('Native platform follows all 90 Unity positions through 16 runtime replacements',withDriver,()=>measure(driver));

test('Convex cooking keeps duplicate vertices and interior noise out of the contact hull',()=>{
    const {state:s}=play(pkg('granite'));
    const p=s.find('Probe').scripts[0],source=p.volume;
    const m=s.meshes.clone(source);
    m.vertices.push(...source.vertices,v(),v(.1,.1,.1));
    m.vertexCount=m.vertices.length;
    const shape=p.bed.shape;
    const set=(key,x)=>s.call('MeshCollider',key,p.bed,[x]);
    set('set_sharedMesh',m);set('set_convex',1);
    assert.equal(shape.cooked.indices.length/4,12);
    assert(shape.cooked.convex);
    const ray={origin:v(.03,2,.07),direction:v(0,-1,0)};
    const hit=()=>s.physics.castCollider(p.bed,ray,5);
    assert.equal(hit().triangleIndex,-1);
    near(hit().point.y,.4);
    const hull=shape.cooked;
    // Failing an assignment must not invalidate the previous collider.
    assert.throws(()=>set('set_sharedMesh',p.source));
    assert.equal(shape.cooked,hull);
    assert.equal(hull.users.size,1);
    set('set_convex',0);
    assert.equal(hull.users.size,0);
    assert(hit().triangleIndex>=0);
    set('set_sharedMesh',null);
    assert.equal(hit(),null);
    assert.equal(s.call('MeshCollider','get_sharedMesh',p.bed,[]),null);
});
test('Native mesh handles are reused beyond the maximum simultaneous mesh count',withDriver,()=>{
    const a=play(pkg('granite'),new Map(),{native:driver});
    const p=a.script('GraniteProbe'),s=a.state;
    try{
        a.tick(50,.02);
        for(let j=0;j<2060;j++){
            const first=p.bed.shape.cooked;
            s.call('MeshCollider','set_sharedMesh',p.bed,[p.platform]);
            assert.equal(first.users.size,0);
            a.tick(1,.02);
        }
        assert.equal(p.extra.shape.cooked.users.size,1);
        near(p.ball.$node.p.y,.35,.003);
    }finally{s.physics.world3D.close()}
});

test('A terrain brush invalidates Recast and PhysX together and preserves sphere cast UVs',both,()=>{
    let builds=0;
    const ref=facts('ridge');
    const a=play(pkg('ridge'),new Map(),{native:driver,bakeNavigation:(input,output)=>{
        builds++;
        return require(nav).bake(input,output);
    }});
    try{
        a.tick(156,.016666666);
        const p=a.script('RidgeProbe');
        assert.equal(builds,2);
        assert.equal(ref.length,211);
        assert.equal(p.observations.length,ref.length);
        for(let i=0;i<ref.length;i++)near(p.observations[i],ref[i],.001);
        near(p.ball.$node.p.y,.65,.003);
        assert.deepEqual(a.logs,[]);
    }finally{a.state.physics.world3D.close()}
});
