import {pairedValues} from './paired-values.mjs';

export const {capture:captureFlare,verify:verifyFlare,checkLayout}=pairedValues({
    title:'Flare',stages:[
        ['Assertion exceptions',28],['Float tolerances',46],
        ['Custom log handler',143],['Shared logger',98],['Pooled instances',2]
    ],checks:49,methods:50,
    sources:['Players/Flare/Runtime/FlareTrial.cs','Players/Flare/Editor/FlareExport.cs'],
    accept:(a,b)=>a===b
});
