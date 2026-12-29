import {pairedValues} from './paired-values.mjs';

export const {capture:captureQuarry,verify:verifyQuarry,checkLayout}=pairedValues({
    title:'Quarry',stages:[
        ['Collider geometry and value snapshots',32],
        ['Closest points on live shapes',1158],
        ['Closest points under alternate transforms',1158],
        ['Penetrating shapes',1340],
        ['Reversed shapes',1340],
        ['Narrow gaps',1340],
        ['Extended contact distance',1340],
        ['Distant shapes',1340]
    ],
    checks:342,methods:12,calls:87,
    sources:['Players/Quarry/Runtime/QuarryTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.0001
});
