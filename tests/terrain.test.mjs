import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath} from '../tools/runtime.mjs';

const {v,vec,len,sub}=polyMath();
const key='../Validation/Fixtures/highland';
const {samples,checks}=JSON.parse(readFileSync('Validation/Fixtures/highland/reference.json'));
const close=(a,b,t=1e-5)=>assert(Math.abs(a-b)<t,a+' vs '+b);
const distance=(a,b,t)=>close(len(sub(a,vec(b))),0,t);

function grid(){
    const a=play(key),s=a.state,p=a.script('HighlandProbe');
    const read=(name,...args)=>s.call('TerrainData',name,p.data,args);
    const tile=(name,...args)=>s.call('Terrain',name,p.tile,args);
    const cast=(u,w)=>s.physics.raycast({origin:v(8*u-4,5.75,6*w-3),direction:v(0,-1,0)},10,1<<28);
    return {a,s,p,read,tile,cast};
}
test('Unity TerrainData agrees at 195 points including corners, both triangle halves and a hole',()=>{
    const {read,tile,cast}=grid();
    assert.equal(samples.length,195);
    let hits=0;
    for(const r of samples){
        const {u,w}=r;
        close(read('GetInterpolatedHeight',u,w),r.height);
        close(tile('SampleHeight',v(8*u-4,5.75,6*w-3)),r.sample);
        distance(read('GetInterpolatedNormal',u,w),r.normal);
        close(read('GetSteepness',u,w),r.steep,.0005);
        const hit=cast(u,w);
        assert.equal(!!hit,r.yes,JSON.stringify({u,w}));
        if(!hit)continue;
        hits++;
        assert.equal(hit.collider.$type,'TerrainCollider');
        assert.equal(hit.triangleIndex,r.index);
        distance(hit.normal,r.face);
        distance(hit.point,r.point);
        distance(hit.barycentricCoordinate,r.weights);
        for(const [q,p] of [[hit.textureCoord,r.uv],[hit.textureCoord2,r.uv2]]){
            close(q.x,p[0]);close(q.y,p[1]);
        }
    }
    assert.equal(hits,166);
});
test('A Unity C# probe edits a cloned grid, creates a neighbor, toggles drawing and restores the authored asset',()=>{
    const {a,s,p,cast}=grid(),original=p.data;
    const node=p.tile.$node,first=node.drawMesh.mesh;
    assert.equal(first.vertexCount,1089);
    assert.equal(first.parts[0].indices.length,2016*3);
    assert.equal(node.parts[0].texture,original.texture);
    assert.deepEqual(checks,[21,28,34]);
    for(let i=0;i<4;i++){
        a.tick(i?20:12);
        assert.equal(p.phase,i+1);
        assert.equal(p.passed,checks[i]??36);
        assert(p.error<.0001);
        assert.equal(node.visible,i!==2);
        assert.equal(!!cast(.5,.5),i===1||i===2);
        assert.equal(node.drawMesh.mesh===first,i===0||i===3);
        const m=p.ground.shape.cooked;
        assert.equal(m.users.size,1);
        assert.equal(node.drawMesh.mesh.parts[0].indices.length,i===0||i===3?6048:6144);
    }
    assert.equal(p.copy.$dead,true);
    assert.equal(p.copy.users.size,0);
    assert.equal(p.tile.data,original);
    assert.equal(s.nodes.filter(n=>n.terrain&&!n.dead).length,1);
    assert.deepEqual(a.logs,[]);
});
test('A rectangular hole mask can remove the entire surface and open just the last cell',()=>{
    const {s,p,read,cast}=grid();
    const mask=s.rectArrays.access('.ctor',null,[32,32],0,0);
    read('SetHoles',0,0,mask);
    assert.equal(p.ground.shape.empty,true);
    assert.equal(cast(.1,.2),null);
    mask[mask.length-1]=1;
    read('SetHoles',0,0,mask);
    assert.equal(p.ground.shape.empty,false);
    assert.equal(p.tile.$node.drawMesh.mesh.parts[0].indices.length,6);
    const hit=cast(.987,.985);
    close(hit.textureCoord.x,.987);
    close(hit.textureCoord.y,.985);
    assert.equal(cast(1,.985),null);
    mask.fill(0);mask[0]=1;
    read('SetHoles',0,0,mask);
    close(cast(.014,.01).textureCoord.x,.014);
    assert.equal(cast(.987,.985),null);
    assert.throws(()=>read('SetHoles',1,0,mask));
    assert.throws(()=>read('GetHeights',-1,0,4,3));
    assert.throws(()=>read('GetAlphamaps',15,0,2,1));
});
test('Terrain resize keeps sample spacing, resets heights and reuses the same model across consumers',()=>{
    const {s,p,read}=grid();
    const clone=s.call('Terrain','CreateTerrainGameObject',null,[p.data]).$node;
    assert.equal(clone.shapes[0].cooked,p.ground.shape.cooked);
    const old=p.ground.shape.cooked;
    const width=read('get_heightmapScale').x;
    read('set_heightmapResolution',65);
    assert.equal(old.users.size,0);
    assert.equal(clone.shapes[0].cooked,p.ground.shape.cooked);
    assert.equal(clone.drawMesh.mesh,p.tile.$node.drawMesh.mesh);
    assert.equal(clone.shapes[0].cooked.users.size,2);
    close(read('get_heightmapScale').x,width);
    close(read('GetHeight',4,4),0);
    close(read('get_size').x,16);
    read('set_heightmapResolution',1025);
    assert.equal(read('get_heightmapResolution'),1025);
    close(read('get_heightmapScale').x,width);
    assert.equal(clone.shapes[0].cooked.grid,p.data);
    const wave=read('GetHeights',431,103,3,3);
    wave[0]=.75;
    read('SetHeights',431,103,wave);
    const height=Math.round(.75*32766)*read('get_size').y/32766;
    close(read('GetHeight',431,103),height);
    const hit=s.physics.raycast({origin:v(-4+431*width,8,-3+103*6/32),direction:v(0,-1,0)},12,1<<28);
    close(hit.point.y,.75+height);
    assert.equal(clone.shapes[0].cooked,p.ground.shape.cooked);
    const data=s.call('TerrainData','.ctor',null,[]);
    for(const [requested,n] of [[0,33],[50,33],[51,65],[84,65],[85,129],[153,257],[289,513],[561,1025],[2049,2049],[4097,4097],[8193,4097]]){
        s.call('TerrainData','set_heightmapResolution',data,[requested]);
        assert.equal(s.call('TerrainData','get_heightmapResolution',data,[]),n);
    }
});
