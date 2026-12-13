// Use only with local, trusted HandVisualizer exports and the private pose file
// made by Validation/Editor/HandSkinTrials.cs. Never commit the source data.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {decode,fromProject,polyHandPose,polyMath} from './runtime.mjs';
const [project,filename]=process.argv.slice(2);
if(!filename)throw Error('Usage: node tools/hand-skin.mjs <local Project folder> <Library/PolySpecs-HandSkin.json> [--write]');
const M=polyMath(),{v,add,sub,mul,scale,rotate,inv,len,vec}=M;
const reference=JSON.parse(readFileSync(filename,'utf8'));
const estimated=[1,6,11,16,21].reduce((m,b)=>m|(1<<b),0);
// A stale Lens can otherwise appear fixed by the checkout's newer solver.
assert(readFileSync(project+'/Assets/Bridge.js','utf8').includes(polyHandPose.toString()),'Rebuild the Lens with the current pose solver');
const solve=polyHandPose(M);
const transform=(w,p)=>add(w.p,rotate(w.q,mul(w.s,p)));
const local=(w,p)=>M.div(rotate(inv(w.q),sub(p,w.p)),w.s);
function summary(errors){
    errors.sort((a,b)=>a-b);
    const mm=x=>Number((x*1000).toFixed(5));
    return {vertices:errors.length,rms:mm(Math.sqrt(errors.reduce((a,b)=>a+b*b,0)/errors.length)),
        p95:mm(errors[Math.floor(.95*errors.length)]),max:mm(errors.at(-1))};
}
function compare(reconstruct){
    const g=fromProject(project),s=g.state;
    g.tick(3);
    const space=s.world(s.map[g.doc.xr.trackingSpace]);
    const hands=[null,...['LeftHand','RightHand'].map(name=>{
        const node=s.nodes.find(n=>n.skin&&!n.prefab&&n.name===name);
        assert(node,'Missing '+name);
        const mesh=decode(g.doc.meshes[node.parts[0].mesh]);
        return {node,mesh,rig:s.map[node.parent].skeleton};
    })];
    const errors=[];
    let worstJoint=0;
    for(const {sample,slot,joints,vertices} of reference){
        const {node,mesh,rig}=hands[slot];
        const worldPoints=joints.map(j=>transform(space,v(...j)));
        const measured=worldPoints.map((p,i)=>estimated&(1<<i)?undefined:p);
        const frame=reconstruct?solve(slot,measured,hands[slot].last):
            {mask:67108863,estimated,joints:joints.flatMap((j,i)=>M.ar(worldPoints[i]).concat(M.ar(M.product(space.q,vec(j.slice(3))))) )};
        hands[slot].last=frame.rotations;
        assert.equal(frame.mask,67108863);assert.equal(frame.estimated,estimated);
        s.spatial.update({slot,x:.5,y:.5,held:false,mode:1,ray:[0,0,0,0,0,1],...frame});
        g.tick();
        for(let i=0;i<26;i++)if(!(estimated&(1<<i))){
            const actual=s.world(rig.joints[i]).p;
            worstJoint=Math.max(worstJoint,len(sub(actual,worldPoints[i])));
        }
        const root=s.world(node),bones=node.skin.bones.map(id=>s.world(s.map[id]));
        const {inverse,weights}=mesh.skin;
        assert.equal(vertices.length,mesh.vertices.length/8);
        const row=[];
        for(let k=0;k<vertices.length;k++){
            const x=mesh.vertices[k*8],y=mesh.vertices[k*8+1],z=mesh.vertices[k*8+2];
            let result=v();
            for(let j=k*4;j<k*4+4;j++){
                if(!weights[j])continue;
                const bone=mesh.skin.bones[j],m=inverse[bone];
                const f=i=>m[i]*x+m[i+4]*y+m[i+8]*z+m[i+12];
                const p=transform(bones[bone],v(f(0),f(1),-f(2)));
                result=add(result,scale(p,weights[j]));
            }
            const e=len(sub(local(root,result),vec(vertices[k])));
            assert(Number.isFinite(e));
            row.push(e);errors.push(e);
        }
        if(process.argv.includes('--verbose'))console.log(reconstruct,slot,sample,summary(row));
    }
    assert.equal(g.logs.filter(s=>/FAULT|Exception/.test(s)).length,0);
    return {...summary(errors),maxLandmarkError:Number((worstJoint*1000).toFixed(6))};
}
const result={unit:'millimetres',reference:'Unity XR Hands HandVisualizer / SkinnedMeshRenderer.BakeMesh',
    poses:reference.length,source:'Synthetic joint flexion and wrist rotation. CPU reconstruction of exported weights.',
    suppliedPoses:compare(false),from21Positions:compare(true)};
console.log(result);
assert.equal(result.poses,40);
assert.equal(result.suppliedPoses.vertices,result.from21Positions.vertices);
assert(result.suppliedPoses.max<.05,'Bind poses, bone assignment or weight encoding changed');
assert(result.from21Positions.maxLandmarkError<.01,'Measured landmarks moved');
assert(result.from21Positions.rms<1.6&&result.from21Positions.p95<3&&result.from21Positions.max<5,'Skin leaves its expected envelope');
if(process.argv.includes('--write'))writeFileSync('Validation/hand-skin.json',JSON.stringify(result,null,2)+'\n');
