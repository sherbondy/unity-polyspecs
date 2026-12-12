import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {fromProject,play,polyMath} from './runtime.mjs';
import assert from 'node:assert/strict';

export function compareHands(app,frames){
    const {state,tick,scripts}=app;
    const {ar}=polyMath();
    const hand=side=>scripts().find(x=>x.tracker?.config?.side===side);
    const error=[0,0,0,0,0];
    let maxPosition=0,pose=0,match=0;
    const mismatches=[],invalid=[];
    tick(2);
    for(const [index,r] of frames.entries()){
        const side=r.slot;
        state.spatial.update({slot:3-side,cancel:true});
        state.spatial.update({slot:side,mask:67108863,x:.5,y:.5,strength:0,held:false,mode:1,
            joints:r.joints,point:r.joints.slice(70,73),rotation:r.joints.slice(73,77),ray:[0,0,0,0,0,1]});
        tick();
        const d=hand(side);
        assert.ok(d.profileOk);
        for(let j=0;j<25;j++){
            const x=d.values[j],y=r.values[j];
            if(!Number.isFinite(x+y)||x===-1&&y!==-1||y===-1&&x!==-1)invalid.push({index,j,x,y});
            error[j%5]=Math.max(error[j%5],Math.abs(x-y));
        }
        const p=ar(state.world(d.tip.$node).p);
        maxPosition=Math.max(maxPosition,Math.hypot(...p.map((x,j)=>x-r.tip[j])));
        match+=+r.matches;pose+=+r.pose;
        if(!!d.matched!==r.matches||!!d.oriented!==r.pose)mismatches.push(index);
    }
    return {frames:frames.length,comparisons:frames.length*25,matchedShapes:match,matchedPoses:pose,
        unsupportedValues:invalid.length,mismatchedDecisions:mismatches.length,maxPosition,
        maxFullCurl:error[0],maxBaseCurl:error[1],maxTipCurl:error[2],maxPinch:error[3],maxSpread:error[4]};
}
export function check(result){
    assert.equal(result.frames,256);
    assert.equal(result.unsupportedValues,0);
    assert.equal(result.mismatchedDecisions,0);
    assert.ok(result.matchedShapes>result.matchedPoses&&result.matchedPoses>0);
    assert.ok(result.maxPosition<.00001);
    for(const k of ['maxFullCurl','maxBaseCurl','maxTipCurl','maxPinch','maxSpread'])assert.ok(result[k]<.002,k);
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
    const local=process.argv.includes('--examples');
    const folder=local?'Examples/gestures':readFileSync('Playground/Builds/latest-hands.txt','utf8').trim();
    const report=local?{}:JSON.parse(readFileSync(folder+'/report.json'));
    const app=local?play('gestures'):fromProject(folder+'/Project');
    const result={unity:report.unity,sha256:report.sha256,...compareHands(app,JSON.parse(readFileSync(folder+'/unity.json')))};
    console.log(result);
    check(result);
    if(!local&&process.argv.includes('--write'))writeFileSync('Validation/hand-shapes.json',JSON.stringify(result,null,2)+'\n');
}
