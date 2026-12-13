import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath,play,decode} from '../tools/runtime.mjs';
const M=polyMath();
function fixture(){
    const projection={ortho:true,size:2,aspect:2,mask:1,near:.1,far:20};
    const sprites=[{name:'Square',mesh:'A',center:[0,0,0],size:[1,1,0]},
        {name:'Skewed',mesh:'B',center:[6,0,0],size:[1,1,0]}];
    const sprite=(id,p,opts={})=>({id,kind:'SpriteRenderer',sprite:0,p,parts:[{mesh:'A',color:[1,1,1,1]}],...opts});
    return polyScene({v:1,display:true,hasDisplay:true,aspect:2,camera:1,sprites,nodes:[
        {id:1,camera:true,projection,p:[0,0,-10]},
        sprite(2,[6,0,0],{shapes:[{size:[1,1,1]}]}),
        sprite(3,[-6,0,0],{parent:2}),
        sprite(4,[0,0,0],{layer:1}),
        sprite(5,[0,0,11]),
        sprite(6,[0,0,-11]),
        sprite(7,[6,0,0],{sprite:1}),
        sprite(8,[4.49,0,0]),
        sprite(9,[-20,2,0])
    ]},[]);
}
test('Offscreen parents, secondary cameras, mask changes and flipped bounds',()=>{
    const s=fixture(),c=s.visibility;
    c.prepare();
    assert.equal(c.required(s.map[2]),true);
    assert(s.map[2].culled);
    assert(s.active(s.map[2]));
    assert(!s.map[3].culled);assert(!s.map[8].culled);
    assert(s.map[4].culled&&s.map[5].culled&&s.map[6].culled&&s.map[7].culled);
    assert(!c.required(s.map[9]));
    assert.equal(s.physics.overlap(M.v(6),.1).length,1);
    s.map[7].flipX=true;
    s.map[1].projection.mask=3;c.prepare();
    assert(!s.map[4].culled&&!s.map[7].culled);
    const n=s.makeNode({camera:true,projection:{target:'rt',mask:1}});
    c.prepare();assert(!s.map[9].culled);
    s.enable(n,false);c.prepare();assert(s.map[9].culled);
    s.map[1].p.x=-20;c.prepare();assert(!s.map[9].culled);
    s.doc.display=false;c.prepare();
    assert(s.nodes.every(n=>!n.culled));
});
test('Rotated camera, reparented bones and non-uniform ancestors remain conservative',()=>{
    const s=fixture(),c=s.visibility;
    s.map[1].q=M.axisAngle(90,M.v(0,0,1));
    s.map[8].p=M.v(0,4.1,0);
    s.map[7].skin={bones:[9],root:9};
    c.prepare();assert(c.required(s.map[9]));assert(!s.map[8].culled);
    s.map[2].s=M.v(-4,.5,1);s.map[3].p=M.v(1.5,0,0);
    c.prepare();assert(!s.map[3].culled);
    delete s.map[7].skin;c.prepare();assert(!c.required(s.map[9]));
});
test('Tile batches retain Unity-space bounds across an offscreen edit',()=>{
    const {state:s,tick,script}=play('../Validation/Fixtures/tiles');
    tick();const probe=script('TileProbe'),m=probe.map;
    const draw=()=>s.tiles.geometry(m,k=>decode(s.doc.meshes[k]));
    const count=draw().size;
    s.call(m.$type,'SetTile',m,[M.v(1024,1024),probe.alternate]);
    const parts=[...draw().values()];
    assert(parts.length>count);
    s.visibility.prepare();
    for(const p of parts)assert(p.bounds&&p.bounds.size.every(v=>v>=0));
    assert(parts.some(p=>!s.visibility.inside(m.$node,p.bounds)));
});
test('Physics cache observes dimension, pose and hierarchy edits in the same frame',()=>{
    const s=fixture(),a=s.map[2],raw=a.shapes[0],get=()=>s.physics.shape(a,raw);
    const b=get();assert.equal(b,get());
    raw.size.x=2;assert.equal(get().half.x,1);
    raw.center.y=2;assert.equal(get().center.y,2);
    a.p.x=0;assert.equal(get().center.x,0);
    assert.equal(s.physics.all(true).length,0);
    assert.equal(s.physics.all(false,2).length,0);
    const body=s.makeNode({body:{mass:1,kinematic:true}});
    s.detach(a,body,false);assert.equal(get().owner,body);
});
