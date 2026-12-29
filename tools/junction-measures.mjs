import {pairedValues} from './paired-values.mjs';

export const {capture:captureJunction,verify:verifyJunction,checkLayout}=pairedValues({
    title:'Junction',stages:[
        ['Initial graph',46],
        ['Layer names',48],
        ['Parents',46],
        ['Selection',48],
        ['Waitlist',46],
        ['Disable volume',46],
        ['Restore volume',46],
        ['Transfer',46],
        ['Leave group',46],
        ['Rejoin',46],
        ['Transfer on callback',46],
        ['Release parent',46],
        ['Pause manager',46],
        ['Pause member',46],
        ['Re-enable',46]
    ],
    checks:208,methods:349,calls:224,
    sources:['Players/Junction/Runtime/JunctionTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.0001
});
