import {pairedValues} from './paired-values.mjs';

export const {capture:captureSearchlight,verify:verifySearchlight,checkLayout}=pairedValues({
    title:'Searchlight',stages:[
        ['Forward',37],
        ['Near overlap',37],
        ['Sphere sweep',37],
        ['Side aim',29],
        ['Trigger off',29],
        ['Trigger on',37],
        ['Shifted ray',29],
        ['Expanded radius',37],
        ['Cone',29],
        ['No layers',29],
        ['Alternate origin',37],
        ['Distance clip',29],
        ['Resample',49],
        ['Thin segments',91],
        ['Rotate',83],
        ['Reenable',83],
        ['Return',91],
        ['Mask',83],
        ['Inspect',91],
        ['Step',91],
        ['Arc',43],
        ['Extend',43],
        ['Sensor',43],
        ['Glance',35],
        ['Release',35],
        ['Restore',37],
        ['Reach',37],
        ['Final',37]
    ],
    checks:549,methods:201,calls:183,
    sources:['Players/Searchlight/Runtime/SearchlightTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.0005
});
