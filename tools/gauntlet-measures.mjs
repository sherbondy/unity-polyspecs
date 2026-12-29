import {pairedValues} from './paired-values.mjs';

export const {capture:captureGauntlet,verify:verifyGauntlet,checkLayout}=pairedValues({
    title:'Gauntlet',stages:[
        ['Provider',3],
        ['Left hand',480],
        ['Saved poses',487],
        ['Stationary hold',480],
        ['Missing joints',474],
        ['Before render',480],
        ['Tracking lost',474],
        ['No repeat loss',474],
        ['Reacquired',480],
        ['Ownership',10],
        ['Per-hand services',6],
        ['Mesh capability',4],
        ['Release and restart',3],
        ['Recreate provider',4]
    ],
    checks:1049,methods:174,calls:208,
    sources:['Players/Gauntlet/Runtime/GauntletTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.00015
});
