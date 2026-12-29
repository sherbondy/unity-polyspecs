import {pairedValues} from './paired-values.mjs';

export const {capture:captureSounding,verify:verifySounding,checkLayout}=pairedValues({
    title:'Sounding',stages:[
        ['Direction and origin rays',256],
        ['Ray values',256],
        ['Sphere sweeps',282],
        ['Ray sphere sweeps',256],
        ['Capsule sweeps',286],
        ['Oriented box sweeps',380],
        ['Volume membership',50],
        ['Line segments and individual obstacles',83],
        ['Queries on a physics scene',189],
        ['Moving a rigidbody',179],
        ['Sensor preference and mask changes',291],
        ['Origins and buffer boundaries',85]
    ],
    checks:428,methods:28,calls:211,
    sources:['Players/Sounding/Runtime/SoundingTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.0001
});
