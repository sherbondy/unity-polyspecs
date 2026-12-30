import test from 'node:test';
import assert from 'node:assert/strict';
import {play,decode,polyMath} from '../tools/runtime.mjs';
import {hand} from '../tools/hands.mjs';

const M=polyMath();
test('Hand Lab exports mirrored closed glove surfaces with a full XR Hands skeleton per side',()=>{
    const g=play('hand-lab');
    const volumes=[];
    for(const [i,name] of ['Left','Right'].entries()){
        const node=g.state.find(name+' glove');
        const rig=g.state.map[node.parent];
        assert.equal(rig.handMesh.tracker.config.side,i+1);
        assert.equal(rig.skeleton.joints.length,26);
        assert.equal(node.skin.bones.length,26);
        for(let j=0;j<26;j++)assert.equal(rig.skeleton.joints[j].id,node.skin.bones[j]);
        const {vertices,indices,skin}=decode(g.doc.meshes[node.parts[0].mesh]);
        const count=vertices.length/8;
        const edges=new Map();
        let volume=0;
        // Reflection in Z reverses winding in the Lens mesh stream.
        for(let t=0;t<indices.length;t+=3){
            const [a,b,c]=Array.from(indices.slice(t,t+3),i=>M.v(...vertices.slice(i*8,i*8+3)));
            const n=M.cross(M.sub(b,a),M.sub(c,a));
            assert(M.len(n)>1e-7,'Degenerate triangle');
            volume-=M.dot(a,n)/6;
            for(let j=0;j<3;j++){
                const u=indices[t+j],v=indices[t+(j+1)%3];
                const id=Math.min(u,v)*65536+Math.max(u,v);
                let e=edges.get(id);
                if(!e)edges.set(id,e={count:0,winding:0});
                e.count++;e.winding+=u<v?1:-1;
            }
        }
        for(const e of edges.values()){
            assert.equal(e.count,2,'Each edge has two faces');
            assert.equal(e.winding,0,'Adjacent faces have consistent winding');
        }
        assert.equal(count-edges.size+indices.length/3,2,'Glove has no holes');
        for(let j=0;j<count;j++){
            const w=skin.weights.slice(4*j,4*j+4);
            assert(Math.abs(w.reduce((sum,x)=>sum+x,0)-1)<1e-6);
        }
        const ml=volume*(g.doc.scale**3);
        assert(ml>200&&ml<500,'Glove volume in cm³');
        volumes.push(ml);
    }
    assert(Math.abs(volumes[0]-volumes[1])<.01,'Left/right scale mismatch');
});

test('Skin and bone overlays toggle independently, restore after Reset and follow each tracking slot',()=>{
    const g=play('hand-lab'),lab=g.script('HandLab'),s=g.state;
    const right=s.find('Right glove'),left=s.find('Left glove');
    const show=n=>!!(n.visible&&s.active(n));
    function poke(control){
        const p=s.world(control.$node).p;
        for(const z of [.22,.12,.08,.05,.02,0,-.01,.05,.1,.2]){
            s.spatial.update(hand(1,p.x,p.y,p.z-z));g.tick(3);
        }
        s.spatial.update({slot:1,cancel:true});g.tick(3);
    }
    g.tick(3);assert(!show(right)&&!show(left));
    s.spatial.update(hand(2,.8,.2,-.4));g.tick(3);
    assert(show(right)&&!show(left));
    poke(lab.wires);assert(!lab.right.showBones&&!lab.right.showJoints);assert(show(right));
    poke(lab.skin);assert(!show(right));assert(lab.right.showJoints&&!lab.right.showBones);
    poke(lab.reset);assert(show(right)&&!show(left));assert(lab.right.showJoints&&lab.right.showBones);
    const tip=s.world(s.map[right.skin.bones[10]]).p;
    assert(M.len(M.sub(tip,M.v(.8,.2,-.4)))<1e-5);
    s.spatial.update({slot:2,cancel:true});g.tick(3);
    assert(!show(right)&&!show(left));
    assert(!g.logs.some(line=>line.includes('FAULT')));
});

test('the exported font material describes the same glyph atlas returned through Unity APIs',()=>{
    const {state:s,doc}=play('hand-lab');
    const material=s.visual.asset(doc.fonts[doc.legacyFont].world.material);
    const image=s.call('Material','get_mainTexture',material,[]);
    const lanes=s.call('Material','GetVector',material,['_MainTex_TexelSize']);
    assert.ok(image.width>0&&image.height>0);
    assert.equal(lanes.z,image.width);
    assert.equal(lanes.w,image.height);
    assert.ok(Math.abs(lanes.x*image.width-1)<1e-6);
    assert.ok(Math.abs(lanes.y*image.height-1)<1e-6);
});
