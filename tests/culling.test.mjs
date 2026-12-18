import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const mesh={kind:'MeshRenderer',bounds:{center:[0,0,0],size:[1,1,1]},parts:[{mesh:'x',color:[1,1,1,1]}]};
function rig(culling,overlay){
    const clips=[2,7,-3].map((value,index)=>({time:1,name:'Move'+index,loop:true,
        motionRoot:{p:[0,0,0,0,1,value*.01,0,0],q:[0,0,0,1]},
        events:!index?[{type:'Animator',time:.13,method:0,args:[]}]:[],
        tracks:[{id:2,key:'p',axis:'x',values:[0,value,0]},
            {id:2,key:'q',axis:'y',values:[0,value*.1,0]},
            {id:2,key:'s',axis:'z',values:[1,1+value*.04,1]}]}));
    const layer=(name,indices)=>({name,initial:0,weight:1,any:[],
        states:indices.map(i=>({name:clips[i].name,full:name+'.'+clips[i].name,speed:1,
            motion:i,transitions:[],write:true}))});
    const layers=[layer('Base',[0,1])];
    if(overlay)layers.push({...layer('Detail',[2]),additive:overlay==='add',weight:.3});
    let events=0;
    const s=polyScene({v:1,animation:true,animationCull:true,targets:{},genericMotion:true,camera:3,
        nodes:[{id:1,animator:{culling,clips,parameters:[],layers,rootMotion:true}},
            {id:2,parent:1},{id:3,camera:true,p:[100,0,-8]},{id:4,parent:1,...mesh}]},[()=>events++]);
    const a=s.map[1].animator;
    return {s,a,events:()=>events,call:(op,...args)=>s.call('Animator',op,a,args)};
}
const coordinates=n=>[n.p.x,n.p.y,n.p.z,n.s.x,n.s.y,n.s.z,n.q.x,n.q.y,n.q.z,n.q.w];
test('Culled rigs preserve events, motion and the last evaluated crossfade across a camera reveal',()=>{
    for(const overlay of [false,'add','override']){
        const reference=rig(0,overlay),hidden=rig(1,overlay);
        const rest=coordinates(hidden.s.map[2]);
        for(let i=0;i<6;i++){
            for(const r of [reference,hidden]){
                if(i===2)r.call('CrossFadeInFixedTime','Move1',.6,0,0);
                if(overlay)r.call('SetLayerWeight',1,.15+i*.08);
                r.s.tick(.05);
            }
            assert.equal(hidden.a.rendered,false);
            assert.deepEqual(coordinates(hidden.s.map[2]),rest);
            assert.deepEqual(coordinates(hidden.s.map[1]),coordinates(reference.s.map[1]));
            assert.equal(hidden.events(),reference.events());
        }
        assert.ok(Math.abs(hidden.s.map[1].p.x)>.001);
        assert.ok(hidden.events()>0);
        assert.ok(hidden.call('IsInTransition',0));
        const count=hidden.events();
        if(overlay)hidden.call('SetLayerWeight',1,0);
        hidden.s.map[3].p.x=0;
        hidden.s.animation.visibility();
        assert.equal(hidden.a.rendered,true);
        assert.deepEqual(coordinates(hidden.s.map[2]),coordinates(reference.s.map[2]));
        assert.notDeepEqual(coordinates(hidden.s.map[2]),rest);
        assert.equal(hidden.events(),count);
        assert.equal(hidden.a.pendingLayers,null);
    }
});

test('Camera membership follows dynamic creation, hierarchy order, activation, destruction and depth edits',()=>{
    const s=polyScene({v:1,targets:{},camera:1,nodes:[{id:1,camera:true},{id:2},{id:3,camera:true}]},[]);
    const order=()=>Array.from(s.cameras.enabled(),n=>n.id);
    const n=s.map[2],go=s.component(n,'GameObject');
    assert.deepEqual(order(),[1,3]);
    const camera=s.call('GameObject','AddComponent',go,[],'Camera');
    assert.deepEqual(order(),[1,2,3]);
    s.call('Transform','SetAsFirstSibling',s.component(n,'Transform'),[]);
    assert.deepEqual(order(),[2,1,3]);
    s.call('Camera','set_depth',camera,[3]);
    assert.deepEqual(order(),[1,3,2]);
    s.enable(n,false);
    assert.deepEqual(order(),[1,3]);
    s.enable(n,true);
    s.call('Camera','set_depth',camera,[-1]);
    assert.deepEqual(order(),[2,1,3]);
    s.call('Object','DestroyImmediate',null,[go]);
    assert.deepEqual(order(),[1,3]);
    assert.ok(!s.cameras.all().includes(n));
});

function body(options={}){
    const projection={ortho:false,fov:90,aspect:1,mask:1,near:.25,far:40};
    return polyScene({v:1,display:true,hasDisplay:true,aspect:1,camera:1,nodes:[
        {id:1,camera:true,projection},
        {id:2,p:[0,0,8],...mesh,kind:'SkinnedMeshRenderer',
            skin:{root:4,bones:[4,5]},bounds:{center:[1,0,0],size:[2,4,2]},...options},
        {id:3,p:[30,0,8],s:[2,1,1]},{id:4,parent:3},{id:5,parent:4}
    ]},[]);
}

test('The root bone locates a skinned AABB and its visible subtree without moving the renderer',()=>{
    const s=body(),r=s.map[2],root=s.map[4],camera=s.map[1],v=s.visibility;
    const bounds=()=>s.rendererBounds(r);
    const planeTest=()=>s.targets.canSee(r,camera,s.targets.planesFor(camera));
    v.prepare();
    assert.deepEqual([bounds().center.x,bounds().center.z,bounds().size.x],[32,8,4]);
    assert.equal(s.rendererBounds(r,true).center.x,1);
    assert.equal(s.world(r).p.x,0);
    assert.equal(planeTest(),false);
    assert.ok(r.culled&&!v.required(r)&&!v.required(root)&&!v.required(s.map[5]));
    s.map[3].p.x=0;
    root.q={x:0,y:0,z:Math.SQRT1_2,w:Math.SQRT1_2};
    v.prepare();
    assert.ok(Math.abs(bounds().center.x)<1e-5&&Math.abs(bounds().center.y-1)<1e-5);
    assert.deepEqual([bounds().size.x,bounds().size.y],[8,2]);
    assert.ok(!r.culled&&[2,3,4,5].every(i=>v.required(s.map[i])));
    assert.ok(planeTest());
    // An explicit world box has priority over bone motion until reset.
    const renderer=s.component(r,'Renderer');
    const fixed=structuredClone(bounds());
    s.call('Renderer','set_bounds',renderer,[fixed]);
    s.map[3].p.x=39;
    v.prepare();assert.equal(r.culled,false);
    s.call('Renderer','ResetBounds',renderer,[]);
    v.prepare();assert.equal(r.culled,true);
    s.map[5].pinned=true;
    v.prepare();assert.ok(v.required(root)&&v.required(s.map[3]));
});

test('Skins without a stable imported box stay eligible for display',()=>{
    for(const options of [{updateOffscreen:true},{bounds:null},{bounds:{size:[0,0,0]}},
        {skin:{root:17,bones:[4,5]}}]){
        const s=body(options);
        s.visibility.prepare();
        assert.ok(!s.map[2].culled&&s.visibility.required(s.map[5]));
    }
});

test('Visibility follows nested rigs, late parenting and detached renderers',()=>{
    const controller=()=>({clips:[],parameters:[],layers:[],culling:1});
    const s=polyScene({v:1,animation:true,animationCull:true,targets:{},camera:1,nodes:[
        {id:1,camera:true,p:[0,0,-8]},{id:2,animator:controller()},
        {id:3,animator:controller(),parent:2},{id:4,parent:3,...mesh},{id:5,parent:2}
    ]},[]);
    const setParent=id=>s.call('Transform','SetParent',s.component(s.map[4],'Transform'),
        [id?s.component(s.map[id],'Transform'):null,0]);
    const seen=()=>{
        s.animation.visibility();
        return [2,3].map(i=>s.map[i].animator.rendered);
    };
    assert.deepEqual(seen(),[false,true]);
    setParent(5);
    assert.deepEqual(seen(),[true,false]);
    s.enable(s.map[5],false);
    assert.deepEqual(seen(),[false,false]);
    setParent(3);
    assert.deepEqual(seen(),[false,true]);
    setParent(null);
    assert.deepEqual(seen(),[false,false]);
});

test('Batched list culling matches independent per-object queries as frusta and layer ranges change',()=>{
    const s=body(),camera=s.map[1],r=s.map[2],p=s.map[3];
    const lens=camera.projection;
    let shown=0,hidden=0;
    for(const spherical of [false,true])for(const cutoff of [0,12,39]){
        lens.layerCullSpherical=spherical;
        lens.layerCullDistances=Array(32).fill(cutoff);
        const planes=s.targets.planesFor(camera),initial=structuredClone(planes);
        for(const custom of [null,{origin:{x:0,y:0,z:0},forward:{x:0,y:0,z:1},
            cullingMask:1,spherical,layerDistances:Array(32).fill(cutoff||40)}]){
            const select=s.targets.selection(camera,planes,custom);
            for(const x of [0,-90,90,0,1,39,-39,12,-12,1,0])for(const z of [-1,0,2,17,40,41,42]){
                p.p.x=x;p.p.z=z;
                const expected=s.targets.canSee(r,camera,planes,custom);
                assert.equal(select(r),expected);
                assert.equal(select(r),expected);
                if(expected)shown++;else hidden++;
            }
            assert.equal(JSON.stringify(planes),JSON.stringify(initial));
        }
    }
    assert(shown>100&&hidden>100);
});
