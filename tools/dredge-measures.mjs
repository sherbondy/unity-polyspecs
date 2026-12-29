import {pairedValues} from './paired-values.mjs';

export const {capture:captureDredge,verify:verifyDredge,checkLayout}=pairedValues({
    title:'Dredge',stages:[
        ['Cast from a collider',117],
        ['Sweep from two poses',155],
        ['Nearby colliders',27],
        ['Distance and ignored pairs',54],
        ['Crane landing',110],
        ['Collider contacts',85],
        ['Scene contacts',181],
        ['Rigidbody contacts',85],
        ['Job option value semantics',68],
        ['Slide result reuse',47],
        ['Finite sweep end points',252]
    ],
    checks:188,methods:71,calls:235,
    sources:['Players/Dredge/Runtime/DredgeTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.0001
});
