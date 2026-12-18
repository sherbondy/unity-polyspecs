import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';

// Run the Lens presentation code, including its real per-part binding and
// visibility decisions. A SceneObject owns each native component. The mocks
// deliberately provide no entry.sprite for ordinary and transient 3D draws.
const lens=readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/lens.js','utf8');
function section(start,end){
    const a=lens.indexOf(start),b=lens.indexOf(end,a+1);
    assert(a>=0&&b>a,start);
    return lens.slice(a,b);
}
function make(){
    let destroyed=0,created=0,skins=0;
    const entries=Object.create(null);
    function child(parent,name){
        const t={setLocalPosition(){},setLocalRotation(){},setLocalScale(){}};
        return {parent,name,getTransform:()=>t,setParent(p){this.parent=p},createComponent(kind){
            if(kind==='Component.Skin'){
                skins++;
                return {bones:new Map(),setSkinBone(name,obj){this.bones.set(name,obj)}};
            }
            assert.equal(kind,'Component.RenderMeshVisual');
            created++;
            const owner=this;
            return {getSceneObject:()=>owner,enabled:false,setSkin(skin){this.binding=skin},
                destroy(){assert(!this.dead);this.dead=true;destroyed++},
                setRenderOrder(order){this.order=order}};
        }};
    }
    const state={doc:{},map:{1:{obj:'a'},2:{obj:'b'}}};
    const api=runInNewContext(
        section('function polyDrawPool()', '// Real Lens Studio backend.')+
        section('    function drawOrder(n)', '    function batches(')+
        section('    function create(n,doc)', '    function mix(')+
        section('    function changed(values,', '    // Dormant sample menus')+
        ';({create,update,present:polyDrawPool()})',
        {entries,child,display:null,root:{},ensure:(_,n)=>n,canvasStencil:null,
            vec3:class{},vec4:class{},rot:x=>x,xyz:x=>x,lightPass:null,rgba:x=>x,
            applySurface(s,item,part){
                if(item.mesh!==part.mesh)item.visual.mesh=item.mesh=part.mesh;
                item.pass??={};
            }});
    const show=(e,n)=>api.update(e,n,true,state.doc,state,null);
    return {entries,create:n=>api.create(n,state.doc),show,
        draw:nodes=>api.present(nodes,entries,api.create,state.doc,show),
        counts:()=>[created,skins,destroyed]};
}
const shape=(id,mesh,skin=null,parts=1)=>({
    id,name:'draw',parent:0,raw:{},s:{x:1,y:1,z:1},p:{x:0,y:0,z:0},q:{x:0,y:0,z:0,w:1},
    parts:Array.from({length:parts},(_,i)=>({mesh:mesh+i,color:{r:1,g:1,b:1,a:1}})),
    order:10,sortLayer:0,skin,visible:true,kind:'MeshRenderer'
});
const visual=(e,i=0)=>e.visuals[i].visual;
test('removing a rig recreates each bound visual on the same owner, even without a sprite',()=>{
    const {show,create,counts}=make();
    const n=shape(42,'arm',{bones:[1,2]},2);
    const e=create(n);
    show(e,n);
    const first=visual(e),second=visual(e,1);
    assert.notEqual(first.getSceneObject(),second.getSceneObject());
    assert.equal(first.binding.bones.get('Joint1'),'b');
    assert.equal(second.binding,first.binding);
    n.skin=null;
    show(e,n);
    for(const [i,old] of [first,second].entries()){
        const next=visual(e,i);
        assert(old.dead&&!next.dead);
        assert.equal(next.getSceneObject(),old.getSceneObject());
        assert.equal(next.binding,undefined);
        assert.equal(next.mesh,'arm'+i);
        assert.equal(next.enabled,true);
        assert.equal(next.order,10);
    }
    show(e,n);
    assert.deepEqual(counts(),[4,1,2]);
    n.skin={bones:[2,1]};
    show(e,n);
    assert.equal(visual(e).binding.bones.get('Joint0'),'b');
    n.cloth={};
    show(e,n);
    assert.equal(visual(e).binding,undefined);
    assert.deepEqual(counts(),[6,1,4]);
});
test('sprite flip proxies are retired on a static swap and rebind to the current pose',()=>{
    const {show,create}=make();
    const n=shape(6,'arm',{bones:[1]});
    n.kind='SpriteRenderer';n.flipX=true;
    const e=create(n);show(e,n);
    assert(e.reflect);
    assert.equal(visual(e).binding.bones.get('Joint0'),e.proxy[0]);
    n.skin=null;n.visible=false;show(e,n);
    assert.equal(e.reflect,false);
    assert.equal(visual(e).getSceneObject(),e.sprite);
    assert.equal(visual(e).enabled,false);
    n.skin={bones:[2]};n.flipX=false;n.visible=true;show(e,n);
    assert.equal(visual(e).enabled,true);
    assert.equal(visual(e).binding.bones.get('Joint0'),'b');
});
test('changing renderer list order and length reuses compatible draws and hides unused layouts',()=>{
    const {entries,draw,counts}=make();
    const id=-1000000;
    const actor=shape(id,'runner',{bones:[2]});
    const stone=shape(id-1,'rock');
    const cloth=shape(id-2,'cloth',{bones:[1]});
    cloth.cloth={};
    draw([actor,stone,cloth]);
    const a=entries[id],b=entries[id-1],c=entries[id-2];
    assert.equal(visual(a).binding.bones.get('Joint0'),'b');
    assert(!visual(b).binding&&!visual(c).binding);
    for(let i=0;i<120;i++){
        const n=shape(id,'tree');
        draw([n]);
        assert.equal(entries[id],b);
        assert.equal(entries[id-1],undefined);
        assert(!a.obj.enabled&&!c.obj.enabled);
        assert(b.obj.enabled&&visual(b).mesh==='tree0');
        n.id=id-1;
        actor.skin={bones:[i%2?1:2]};
        draw([actor,n,cloth]);
        assert.equal(entries[id],a);
        assert.equal(entries[id-1],b);
        assert.equal(entries[id-2],c);
        assert.equal(visual(a).binding.bones.get('Joint0'),i%2?'a':'b');
        assert(a.obj.enabled&&b.obj.enabled&&c.obj.enabled);
    }
    draw([]);
    assert(!a.obj.enabled&&!b.obj.enabled&&!c.obj.enabled);
    assert.equal(Object.keys(entries).length,0);
    assert.deepEqual(counts(),[3,1,0]);
});
