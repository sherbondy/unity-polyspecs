import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

export const {verify:verifySwing,capture:captureSwing}=componentEvidence({
    name:'Swing',id:'swing',test:'JointSwingStops',count:2304,checks:432,tolerance:.00002,
    validate(expected,actual,proof){
        assert(proof.nativeBytes>0);
        // Two joint types, four axis configurations, six combinations of
        // spin, limit, restitution and contact distance. Eight samples each.
        for(const data of [expected,actual])for(let i=0;i<48;i++){
            let rest=false;
            for(let j=0;j<8;j++){
                const index=i*48+j*6;
                assert(Math.abs(1-Math.hypot(...data.slice(index,index+3)))<1e-5);
                const speed=Math.hypot(...data.slice(index+3,index+6));
                if(j===0)assert(speed>.85);
                if(speed<.0001)rest=true;
            }
            if(i%6===0&&Math.floor(i/6)%4<2)assert(rest);
        }
    }
});
