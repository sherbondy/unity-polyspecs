import {pairedValues} from './paired-values.mjs';

export const {capture:captureSignet,verify:verifySignet,checkLayout}=pairedValues({
    title:'Signet',stages:[
        ['Authored pose',10],
        ['Two hands',239],
        ['Swap values',239],
        ['Head direction',239],
        ['Before render',239],
        ['Missing tip',239],
        ['Target direction',239],
        ['Live rules',25]
    ],
    checks:134,methods:193,calls:226,
    sources:['Players/Signet/Runtime/SignetTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.00065
});
