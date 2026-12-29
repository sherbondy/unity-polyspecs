import {pairedValues} from './paired-values.mjs';

export const {capture:captureRivet,verify:verifyRivet,checkLayout}=pairedValues({
    title:'Rivet',stages:[
        ['Static surface and two boxes',140],
        ['Static surface and disk above box',140],
        ['Static surface and box above disk',140],
        ['Static surface and two disks',140],
        ['Static actor and two boxes',140],
        ['Static actor and disk above box',140],
        ['Static actor and box above disk',140],
        ['Static actor and two disks',140],
        ['Kinematic actor and two boxes',140],
        ['Kinematic actor and disk above box',140],
        ['Kinematic actor and box above disk',140],
        ['Kinematic actor and two disks',140],
        ['Dynamic actor and two boxes',140],
        ['Dynamic actor and disk above box',140],
        ['Dynamic actor and box above disk',140],
        ['Dynamic actor and two disks',140]
    ],
    checks:64,methods:10,calls:37,
    sources:['Players/Rivet/Runtime/RivetTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.0001
});
