// Compare the emitted runtime against 2D Animation's own UpdateIK. Keep
// transforms and art private. Public metrics include counts and errors only.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fromProject,polyMath} from './runtime.mjs';
const [gem,harvest]=process.argv.slice(2);
if(!harvest)throw Error('Usage: node tools/ik.mjs <Gem project> <Harvest project> [--write]');
const {vec,sub,len,dot,qnorm}=polyMath();
const rows=[];
for(const [base,scene,sample,count] of [[gem,'Main','Gem Hunter Match',3],[harvest,'Farm_Outdoor','Happy Harvest',6],[harvest,'House_Interior','Happy Harvest',12]]){
    const folder=join(readFileSync(join(base,'Builds/latest-ik.txt'),'utf8').trim(),scene);
    const {state:s,logs,tick}=fromProject(join(folder,'Project'));
    const report=JSON.parse(readFileSync(join(folder,'report.json'),'utf8'));
    const refs=JSON.parse(readFileSync(join(folder,'reference.json'),'utf8'));
    assert(report.accepted&&report.signatureVerified);
    assert.equal(refs.length,count);assert(!s.nodes.some(n=>n.sound));
    let maxPosition=0,maxDegrees=0,sum=0,joints=0;
    const solved=[];
    for(const ref of refs){
        const c=s.find(ref.node).ikSolver;
        assert.equal(c.chain.nodes.length,3);
        for(const pose of ref.poses){
            c.flip=pose.flip;c.constrainRotation=pose.constrainRotation;
            c.solveFromDefaultPose=pose.solveFromDefaultPose;
            c.chain.nodes.forEach((n,i)=>n.q=vec(ref.rest[i]));
            const target=c.chain.target.$node;
            s.move(target,vec(pose.goal));s.turn(target,vec(pose.orientation));
            s.call('U2D.IK.Solver2D','UpdateIK',c,[pose.weight]);
            c.chain.nodes.forEach((n,i)=>{
                const error=len(sub(s.world(n).p,vec(pose.positions[i])));
                const a=qnorm(n.q),b=qnorm(vec(pose.rotations[i]));
                const degrees=360/Math.PI*Math.acos(Math.min(1,Math.abs(dot(a,b)+a.w*b.w)));
                if(degrees>.2||error>.0002)solved.push([ref.node,ref.poses.indexOf(pose),i,error,degrees]);
                maxDegrees=Math.max(maxDegrees,degrees);maxPosition=Math.max(maxPosition,error);
                sum+=error*error;joints++;
            });
        }
    }
    tick(60);assert.equal(logs.length,0);
    const row={sample,scene,chains:count,poses:refs.length*16,joints,maxPosition,rmsPosition:Math.sqrt(sum/joints),maxDegrees,
        packageBytes:report.packageBytes,sha256:report.sha256};
    console.log(row);rows.push(row);
    if(solved.length)console.log('Outliers',solved.length,solved.slice(0,4));
    assert(maxDegrees<.2&&maxPosition<.0002);
}
const data={reference:'Unity 2D Animation LimbSolver2D.UpdateIK',unit:'World units and degrees',
    scope:'Isolated source chains. Full and partial weights, reachable and unreachable targets, mirrored bends, target rotation and default poses.',rows};
if(process.argv.includes('--write'))writeFileSync('Validation/ik.json',JSON.stringify(data,null,2)+'\n');
