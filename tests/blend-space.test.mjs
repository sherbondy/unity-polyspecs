import test from 'node:test';
import assert from 'node:assert/strict';
import {blendRig,compareBlendSpaces} from '../tools/blend-spaces.mjs';

function close(values,expected){
    assert.equal(values.length,expected.length);
    for(const [i,v] of values.entries())assert(Math.abs(v-expected[i])<1e-5,'index '+i+' '+v+' versus '+expected[i]);
}
const four=[[1,0],[0,1],[-1,0],[0,-1]],five=[[0,0],...four];
const direct={type:'Direct',points:four.slice(0,2),rest:-2};
test('Simple directional trees blend the two bracketing rays with an idle clip or a shared remainder',()=>{
    const {read}=blendRig({type:'SimpleDirectional2D',points:five});
    close(read(.5,.25),[2,.25,.5,.25,0,0]);
    close(read(1,3),[2.75,0,.25,.75,0,0]);
    close(read(-1,-3),[4.75,0,0,0,.25,.75]);
    close(read(0,0),[1,1,0,0,0,0]);
    const open=blendRig({type:'SimpleDirectional2D',points:four});
    close(open.read(0,0),[2.5,.25,.25,.25,.25]);
    close(open.read(.5,0),[1.75,.625,.125,.125,.125]);
});

test('Freeform directional and Cartesian surfaces select different contributing motions',()=>{
    const points=[[0,0],[1,0],[2,0],[0,1],[-1,0]];
    const radial=blendRig({type:'FreeformDirectional2D',points});
    const plane=blendRig({type:'FreeformCartesian2D',points});
    for(const rig of [radial,plane]){
        close(rig.read(0,0),[1,1,0,0,0,0]);
        close(rig.read(0,1),[4,0,0,0,1,0]);
        close(rig.read(1.5,0),[2.5,0,.5,.5,0,0]);
    }
    assert.notDeepEqual(plane.read(.5,.6),radial.read(.5,.6));
    for(let i=-30;i<=30;i++)for(let j=-30;j<=30;j++){
        for(const rig of [plane,radial]){
            const [pose,...weights]=rig.read(i/10,j/10);
            assert(weights.every(x=>x>=0&&x<=1));
            close([weights.reduce((s,v)=>s+v,0),pose],[1,weights.reduce((s,v,n)=>s+(n+1)*v,0)]);
        }
    }
    assert.throws(()=>compareBlendSpaces('6000.7.1f1\n{}'));
});

test('Direct contributions preserve partial influence and the author normalization setting',()=>{
    const raw=blendRig(direct),capped=blendRig({...direct,normalize:true});
    for(const rig of [raw,capped]){
        close(rig.read(-1,-1),[-2,0,0]);
        close(rig.read(-1,.3),[-.8,0,.3]);
        close(rig.read(.1,.3),[-.5,.1,.3]);
    }
    close(raw.read(.5,1),[2.5,.5,1]);
    close(capped.read(.5,1),[5/3,1/3,2/3]);
    close(raw.read(3,0),[3,3,0]);
    close(capped.read(3,0),[1,1,0]);
    const timed=blendRig({...direct,durations:[.375,2.5]});
    timed.read(.1,.3);
    close([timed.call('GetCurrentAnimatorStateInfo',0).length],[1.96875]);
});

test('A parent hidden between frames applies the Animator keep-state and write-defaults flags separately',()=>{
    for(const keep of [false,true])for(const write of [false,true]){
        const {read,call,s,pose,player}=blendRig({...direct,normalize:true});
        call('set_keepAnimatorStateOnDisable',keep);
        call('set_writeDefaultValuesOnDisable',write);
        const snapshot=()=>[pose(),call('GetFloat','X'),call('get_isInitialized'),
            call('GetCurrentAnimatorStateInfo',0).normalizedTime];
        read(.75,.5,.5);
        close(snapshot(),[1.4,.75,1,.5]);
        s.call('Behaviour','set_enabled',player,[0]);
        s.animation.update(player,.25);
        close(snapshot(),[1.4,.75,1,.5]);
        s.call('Behaviour','set_enabled',player,[1]);
        s.enable(s.map[3],false);
        const hidden=write?-2:1.4;
        close(snapshot(),[hidden,keep?.75:0,0,keep?.5:0]);
        s.enable(s.map[3],true);
        call('Update',0);
        close(snapshot(),[keep?1.4:hidden,keep?.75:0,1,keep?.5:0]);
        call('WriteDefaultValues');
        close([pose()],[keep?-2:hidden]);
    }
});
