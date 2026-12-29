import {pairedValues} from './paired-values.mjs';

export const {capture:captureDeflector,verify:verifyDeflector,checkLayout}=pairedValues({
    title:'Deflector',stages:[
        ['Default impact',70],
        ['Ignore impact',70],
        ['Limit impulse',70],
        ['Launch ball',70],
        ['Moving belt',70],
        ['Slippery belt',70],
        ['Scale mass and inertia',70],
        ['Deflect contact',70],
        ['Continuous collision',70],
        ['Pass through shield',70]
    ],
    checks:41,methods:16,calls:116,
    sources:['Players/Deflector/Runtime/DeflectorTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.0001
});
