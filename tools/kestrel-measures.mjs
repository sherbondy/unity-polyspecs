import {pairedValues} from './paired-values.mjs';

export const {capture:captureKestrel,verify:verifyKestrel,checkLayout}=pairedValues({
    title:'Kestrel',stages:[
        ['Rig',51],
        ['Sweep',51],
        ['Settle',51],
        ['Reverse',51],
        ['Nearest',51],
        ['Ignore',51],
        ['Collide',51],
        ['Layer union',51],
        ['Select',51],
        ['Disable sensor',51],
        ['Sensor loss',51],
        ['Unregister',51],
        ['Enable pad',51],
        ['Re-enter',51],
        ['Suspend',51],
        ['Re-enable',51],
        ['Overlap restored',51],
        ['Start trigger',51],
        ['Rebuild contacts',51],
        ['Move out',51],
        ['Clear',51],
        ['Shift',51],
        ['Reorder',51],
        ['Final',51]
    ],
    checks:450,methods:263,calls:239,
    sources:['Players/Kestrel/Runtime/KestrelTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.0001
});
