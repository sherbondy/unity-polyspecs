import test from 'node:test';
import assert from 'node:assert/strict';
import {play,polyMath,polyScene} from '../tools/runtime.mjs';
const M=polyMath();

test('Shadow profile follows relative poses and keeps tint and camera changes allocation-free',()=>{
    const {state:s}=play('../Validation/Fixtures/shadows');
    const l=s.find('Light 0 1').light2D,c=s.find('Post 0 1').shadow2D;
    const plan=()=>s.light2D.plan(new Set([0]));
    const row=plan();
    assert.equal(row.casters.length,8);assert.equal(l.$variants.length,1);
    const casters=l.$variants[0].shadow.casters;
    const profile=p=>s.shadow2D.profile(l,casters,p);
    const p=profile(),ray=(j=0)=>p.pixels[4*j]*p.r/255;
    assert.equal(p.revision,1);assert.equal(p.hits.length,2);
    assert(Math.abs(ray()-.90)<.01);
    assert(Math.abs(ray(511)-ray())<.01,'continuous at positive X');
    assert.equal(p.pixels[256*4],255);
    s.move(s.map[s.doc.camera],M.v(-.3,.7,-4));
    s.call(l.$type,'set_intensity',l,[.48]);
    s.call(l.$type,'set_shadowIntensity',l,[1.3]);
    assert.equal(l.shadowIntensity,1);
    assert.equal(plan(),row);assert.equal(profile(p),p);assert.equal(p.revision,1);
    s.move(c.$node,M.v(-1.58,3));
    assert.equal(profile(p),p);assert.equal(p.revision,2);
    assert(Math.abs(ray()-1.10)<.01);
    s.call(c.$type,'set_selfShadows',c,[true]);
    assert.equal(c.castingOption,2);profile(p);
    assert(Math.abs(ray()-.74)<.01);
    s.call(c.$type,'set_castsShadows',c,[false]);
    assert.equal(c.castingOption,0);profile(p);
    assert.equal(p.pixels[0],255);assert(p.pixels[1]<p.pixels[2]);
    s.call(c.$type,'set_selfShadows',c,[false]);profile(p);
    assert.equal(c.castingOption,3);assert.equal(p.pixels[1],255);
    s.call(l.$type,'set_shadowsEnabled',l,[false]);
    assert.equal(profile(p),null);assert.notEqual(plan(),row);assert.equal(l.$variants,null);
    s.dispose(c.$node);assert.equal(plan().casters.length,7);
});

function newScene(){
    const light2D={lightType:3,blendStyleIndex:0,intensity:1,color:[1,1,1,1],
        pointLightOuterRadius:4,shadowsEnabled:true};
    const shadow2D={layers:[1],path:[[-.2,-.2],[.2,-.2],[.2,.2],[-.2,.2]],castingOption:1,face:false};
    return polyScene({v:1,camera:1,light2D:true,shadow2D:true,nodes:[
        {id:1,camera:true,p:[0,0,-10],projection:{ortho:true}},
        {id:2,light2D},{id:3,layer:6,p:[0,1,0],shadow2D},{id:4,layer:0,p:[0,-1,0],shadow2D:{...shadow2D,layers:[2,3]}}
    ]},[]);
}
test('Only distinct occluder sets split lighting passes, including sorting layers and culling masks',()=>{
    const s=newScene(),l=s.map[2].light2D;
    const levels=new Map([0,1,2,3,4].map(i=>[i,{camera:s.map[1],level:i,mask:-1}]));
    const plan=()=>s.light2D.plan(levels);
    const first=plan();
    assert.equal(first.groups.length,3);
    assert.equal(l.$variants.length,2);
    assert.equal(first.slots.get(2)[0],first.slots.get(3)[0]);
    assert.equal(first.slots.get(0)[0],first.slots.get(4)[0]);
    assert.equal(l.$mask,7);
    const c=l.$variants[0].shadow.casters;
    assert.equal(c[0],s.map[3].shadow2D);
    const p=s.shadow2D.profile(l,c);
    assert(Math.abs(p.pixels[128*4]*4/255-.8)<.01,'line-only extrusion begins at the near face');
    assert.equal(p.pixels[384*4],255);
    levels.get(1).mask=1;
    assert.equal(plan().groups.length,2);
    s.map[3].layer=0;assert.equal(plan().groups.length,3);
    s.call('Behaviour','set_enabled',c[0],[false]);
    assert.equal(plan().groups.length,2);
    s.move(s.map[4],M.v(1000,1000));
    assert.equal(s.shadow2D.profile(l,l.$variants[0].shadow.casters),null);
    s.move(s.map[4],M.v(0,0));
    const inside=s.shadow2D.profile(l,l.$variants[0].shadow.casters);
    for(let j=0;j<inside.pixels.length;j+=4)assert.equal(inside.pixels[j],255);
});

test('Sprite providers and changing collider bounds invalidate only their own silhouette',()=>{
    const {state:s}=play('../Validation/Fixtures/shadows');
    const plan=s.light2D.plan(new Set([0]));
    const strip=(l,p)=>s.shadow2D.profile(l,l.$variants[0].shadow.casters,p);
    const post=s.find('Post 3 1'),box=post.shapes[0],lamp=s.find('Light 3 1').light2D;
    assert.equal(post.shadow2D.collider,0);
    const baseline=strip(lamp),left=baseline.pixels[0];
    box.size.x+=.2;
    assert.equal(strip(lamp,baseline),baseline);
    assert.equal(baseline.revision,2);
    assert(baseline.pixels[0]>left);
    const sprite=s.find('Post 0 -1'),right=s.find('Light 0 -1').light2D;
    assert(sprite.shadow2D.sprite);
    const p=strip(right);
    assert.equal(p.hits.length,2);
    assert(Math.abs(p.pixels[256*4]*p.r/255-.92)<.01);
    sprite.visible=false;strip(right,p);
    assert(!p.hits.includes(sprite.shadow2D));assert.equal(p.pixels[256*4],255);
    sprite.visible=true;strip(right,p);
    assert.equal(p.revision,3);assert.equal(plan,s.light2D.plan(new Set([0])));
});
