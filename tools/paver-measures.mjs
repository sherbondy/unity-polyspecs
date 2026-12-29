import {pairedValues} from './paired-values.mjs';

export const {capture:capturePaver,verify:verifyPaver,checkLayout}=pairedValues({
    title:'Paver',stages:[
        ['Bake a two-part surface',250],
        ['Mirror the path',248],
        ['Cooking option matrix',1088],
        ['Lift the surface',246],
        ['Reassign a changed mesh',496],
        ['Non-uniform scale',240],
        ['Convex query',176],
        ['Reuse the triangle mesh',248],
        ['Release the vertex buffer',249],
        ['Retire both colliders',2]
    ],
    checks:128,methods:11,calls:65,
    sources:['Players/Paver/Runtime/PaverTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.00015
});
