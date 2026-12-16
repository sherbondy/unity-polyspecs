import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

export const {verify:verifyCoordinate,capture:captureCoordinate}=componentEvidence({
    name:'Coordinate',id:'coordinate',test:'CheckGrid',count:60,checks:3974,tolerance:0,
    validate(expected){
        for(let step=0;step<4;step++){
            const width=step%2===0?19:-19,height=step<2?13:-13;
            const x=width>0?-5:-24,y=height>0?3:-10;
            const sum=247*(5*(x+9)-3*(y+6)+step);
            assert.deepEqual(expected.slice(step*15,step*15+15),[
                -5,3,width,height,x,y,x+19,y+13,248,19,234,228,sum,256,32
            ]);
        }
    }
});
