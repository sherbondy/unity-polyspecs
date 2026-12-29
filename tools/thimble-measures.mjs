import {pairedValues} from './paired-values.mjs';

export const {capture:captureThimble,verify:verifyThimble,checkLayout}=pairedValues({
    title:'Thimble',stages:[
        ['Rig',55],
        ['Enter',55],
        ['Approach',55],
        ['Touch',55],
        ['Partial depth',55],
        ['Press',55],
        ['Held',55],
        ['Release',55],
        ['Withdraw',55],
        ['Exit',55],
        ['Filter required',55],
        ['Bypass',55],
        ['Return',55],
        ['Disabled filter',55],
        ['Enable filter',55],
        ['Exclude layer',55],
        ['Ignore trigger',55],
        ['Collide trigger',55],
        ['Approach trigger',55],
        ['Trigger press',55],
        ['Cancel',55],
        ['New threshold',55],
        ['Approach again',55],
        ['Contact again',55],
        ['Offset depth',55],
        ['Second press',55],
        ['Move back',55],
        ['Disable shape',55],
        ['Re-enable shape',55],
        ['Balanced',55]
    ],
    checks:322,methods:270,calls:272,
    sources:['Players/Thimble/Runtime/ThimbleTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.0001
});
