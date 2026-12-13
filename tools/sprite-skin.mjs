// Run on local private results only. Compares the exported byte stream and
// transform hierarchy against the installed 2D Animation package's Deform method.
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {fromProject,decode,polyMath} from './runtime.mjs';
const [gem,harvest]=process.argv.slice(2);
if(!harvest)throw Error('Usage: node tools/sprite-skin.mjs <Gem project> <Harvest project> [--write]');
const {v,vec,add,sub,mul,div,scale,rotate,inv,len}=polyMath();
const local=(n,p)=>div(rotate(inv(n.q),sub(p,n.p)),n.s);
const rows=[];
for(const [base,scene,sample,expected] of [[gem,'Main','Gem Hunter Match',23],
     [harvest,'Farm_Outdoor','Happy Harvest',86],[harvest,'House_Interior','Happy Harvest',52]]){
    const folder=join(readFileSync(join(base,'Builds/latest-sprites.txt'),'utf8').trim(),scene);
    const {doc,state:s,tick,logs}=fromProject(join(folder,'Project'));
    const refs=JSON.parse(readFileSync(join(folder,'reference.json'),'utf8'));
    const report=JSON.parse(readFileSync(join(folder,'report.json'),'utf8'));
    assert(report.accepted&&report.signatureVerified);
    assert.equal(refs.length,expected);
    assert.equal(s.nodes.filter(n=>n.skin&&n.spriteRig).length,expected);
    assert.equal(s.nodes.filter(n=>n.sound).length,0);
    assert.equal(logs.length,0,logs.join(' | '));
    const toWorld=(node,p)=>{
        for(let n=node;n;n=s.map[n.parent])p=add(n.p,rotate(n.q,mul(n.s,p)));
        return p;
    };
    const toLocal=(n,p)=>n?local(n,toLocal(s.map[n.parent],p)):p;
    let comparisons=0,vertices=0,maxError=0,sum=0,zeroVertices=0,maxBones=0;
    for(const ref of refs){
        const node=s.find(ref.node);
        const record=doc.meshes[node.parts[0].mesh];
        const mesh=decode(record),{inverse,bones,weights}=mesh.skin;
        assert.equal(inverse.length,node.skin.bones.length);
        assert.deepEqual(Array.from(node.skin.bones).slice(0,node.spriteRig.bones.length),Array.from(node.spriteRig.bones));
        vertices+=mesh.vertices.length/8;
        maxBones=Math.max(maxBones,node.spriteRig.bones.length);
        zeroVertices+=record.skin.collapsed?.length||0;
        assert.equal(ref.samples.length,9);
        for(const pose of ref.samples){
            assert.equal(pose.xyz.length,mesh.vertices.length/8*3);
            assert.equal(pose.rotations.length,node.spriteRig.bones.length);
            pose.rotations.forEach((q,i)=>s.map[node.spriteRig.bones[i]].q=vec(q));
            for(let i=0;i<mesh.vertices.length/8;i++){
                const [x,y,z]=mesh.vertices.slice(8*i,8*i+3);
                let point=v();
                for(let j=4*i;j<4*i+4;j++){
                    if(!weights[j])continue;
                    const index=bones[j],mat=inverse[index];
                    const at=r=>mat[r]*x+mat[r+4]*y+mat[r+8]*z+mat[r+12];
                    const bound=v(at(0),at(1),-at(2));
                    point=add(point,scale(toWorld(s.map[node.skin.bones[index]],bound),weights[j]));
                }
                const error=len(sub(toLocal(node,point),vec(pose.xyz.slice(i*3,i*3+3))));
                assert(Number.isFinite(error));
                maxError=Math.max(maxError,error);sum+=error*error;comparisons++;
            }
        }
    }
    tick(60);
    const row={sample,scene,instances:refs.length,posesPerInstance:9,vertices,zeroVertices,maxBones,comparisons,
        maxError,rms:Math.sqrt(sum/comparisons),packageBytes:report.packageBytes,sha256:report.sha256};
    console.log(row);
    assert(maxError<.0002,'Inspect sprite weights, pivot, bind matrices and vertex order');
    rows.push(row);
}
const results={reference:'Unity 2D Animation SpriteSkinUtility.Deform',unit:'Sprite-local Unity units',
    scope:'Isolated armatures and sampled joint rotations. CPU comparison of exported vertex data. No application code or audio.',
    rows};
if(process.argv.includes('--write'))writeFileSync('Validation/sprite-skin.json',JSON.stringify(results,null,2)+'\n');
