import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

export const {verify:verifyContacts,capture:captureContacts}=componentEvidence({
    name:'Contacts',id:'contacts',test:'ConstraintContacts',count:1080,checks:182,tolerance:.0005,
    validate(expected,actual){
        // 5 constraint combinations × 3 motions × 3 shapes × 4 samples.
        // Compare Euclidean distance and velocity in their own units.
        assert.deepEqual(expected.slice(0,3),[-.0000011026859283447266,-5.364418029785156e-7,.000005505979061126709]);
        for(let index=0;index<expected.length;index+=3){
            const error=Math.hypot(...[0,1,2].map(i=>expected[index+i]-actual[index+i]));
            const position=index%6===0;
            assert(error<=(position?.00005:.0005),
                'Sample '+Math.floor(index/6)+' differs by '+error+(position?' m':' m/s'));
        }
    }
});
