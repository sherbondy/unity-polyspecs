import {pairedValues} from './paired-values.mjs';

export const {capture:captureTumbler,verify:verifyTumbler,checkLayout}=pairedValues({
    title:'Tumbler',stages:[
        ['Trigger only',330],
        ['Single requested shape',330],
        ['Both compound shapes',330],
        ['Pressure plate',330],
        ['Heavier hammer',330],
        ['Removed subscriber',330]
    ],
    checks:78,methods:16,calls:85,
    sources:['Players/Tumbler/Runtime/TumblerTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.0001
});
