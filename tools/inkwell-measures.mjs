import {pairedValues} from './paired-values.mjs';

export const {capture:captureInkwell,verify:verifyInkwell,checkLayout}=pairedValues({
    title:'Inkwell',stages:[
        ['Register',29],
        ['Button hover',29],
        ['Press',29],
        ['Hold',29],
        ['Release',29],
        ['Toggle hover',29],
        ['Toggle down',29],
        ['Toggle up',29],
        ['Return',29],
        ['Press again',29],
        ['Move off',29],
        ['Release away',29],
        ['Slider hover',29],
        ['Slider down',29],
        ['Scrub',29],
        ['Drag',29],
        ['Slider up',29],
        ['Disabled control',29],
        ['Disabled down',29],
        ['Disabled up',29],
        ['Mask',29],
        ['Restore',29],
        ['Cancel down',29],
        ['Detach',29],
        ['Wait',29],
        ['Rejoin',29],
        ['Final press',29],
        ['Final click',29],
        ['Exit',29]
    ],
    checks:148,methods:304,calls:337,
    sources:['Players/Inkwell/Runtime/InkwellTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.0001
});
