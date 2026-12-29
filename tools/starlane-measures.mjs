import {pairedValues} from './paired-values.mjs';

export const {capture:captureStarlane,verify:verifyStarlane,checkLayout}=pairedValues({
    title:'Starlane',stages:[
        ['Catalog and hazard order',9],['Pilot and wave',10],
        ...Array.from({length:60},(_,i)=>['Frame '+((i+1)*5),12]),
        ['Projectiles, hazards and score',6]
    ],checks:12,methods:21,
    sources:['Players/Starlane/Runtime/StarlaneTrial.cs','Players/Starlane/Runtime/StarlaneControl.cs',
        'Players/Starlane/Editor/StarlaneExport.cs'],
    accept:(a,b,stage,i)=>Math.abs(a-b)<=(stage>1&&stage<62&&(i===7||i===8)?.01:.00001)
});
