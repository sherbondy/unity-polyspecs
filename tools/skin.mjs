import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {fromProject,decode,polyMath} from './runtime.mjs';
const dir=readFileSync('Playground/Builds/latest-skin.txt','utf8');
const {state:s,doc}=fromProject(dir+'/Project');
const poses=JSON.parse(readFileSync(dir+'/reference.json','utf8'));
const node=s.find('Deformed');
const mesh=decode(doc.meshes[node.parts[0].mesh]);
assert.equal(mesh.skin.inverse.length,6);
assert.equal(node.skin.bones.length,6);
const {v,vec,sub,scale,add,mul,div,rotate,inv,len}=polyMath();
const transform=(w,p)=>add(w.p,rotate(w.q,mul(w.s,p)));
const local=(w,p)=>div(rotate(inv(w.q),sub(p,w.p)),w.s);
const {inverse,bones,weights}=mesh.skin;
let maximum=0,squared=0,count=0;
for(const pose of poses){
    pose.bones.forEach((q,i)=>s.map[node.skin.bones[i]].q=vec(q));
    const world=node.skin.bones.map(id=>s.world(s.map[id])),root=s.world(node);
    for(let k=0;k<mesh.vertices.length;k+=8){
        const [x,y,z]=mesh.vertices.slice(k,k+3);
        const expected=vec(pose.points[Math.round(mesh.vertices[k+6]*356)]);
        let point=v();
        for(let i=k/2;i<k/2+4;i++){
            const index=bones[i],weight=weights[i];
            if(weight===0)continue;
            const matrix=inverse[index];
            const component=j=>matrix[j]*x+matrix[j+4]*y+matrix[j+8]*z+matrix[j+12];
            const p=v(component(0),component(1),-component(2));
            point=add(point,scale(transform(world[index],p),weight));
        }
        const error=len(sub(local(root,point),expected));
        assert.ok(Number.isFinite(error));
        maximum=Math.max(maximum,error);squared+=error*error;count++;
    }
}
const result={poses:poses.length,joints:node.skin.bones.length,vertices:mesh.vertices.length/8,
    comparisons:count,maxError:maximum,rms:Math.sqrt(squared/count),unit:'Unity world unit',reference:'SkinnedMeshRenderer.BakeMesh'};
console.log(result);
assert.equal(count,8925);
assert.ok(maximum<.00005);
if(process.argv.includes('--write'))writeFileSync('Validation/skinning.json',JSON.stringify(result,null,2)+'\n');
