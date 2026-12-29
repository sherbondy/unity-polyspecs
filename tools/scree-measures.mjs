import {pairedValues} from './paired-values.mjs';

export const {capture:captureScree,verify:verifyScree,checkLayout}=pairedValues({
    title:'Scree',stages:[
        ['Initial dimensions',18],
        ['Flush footing',54],
        ['Step up',54],
        ['Traverse',54],
        ['Slide along a wall',54],
        ['Drop down',54],
        ['Low ceiling',108],
        ['Pair filtering',110],
        ['Resize and collision flags',126],
        ['Falling and steering',1134],
        ['Climb an incline',162],
        ['Steep slope',108],
        ['Low step offset',108]
    ],
    checks:58,methods:13,calls:70,
    sources:['Players/Scree/Runtime/ScreeTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.0003
});
