import {pairedValues} from './paired-values.mjs';

export const {capture:captureWindbreak,verify:verifyWindbreak,checkLayout}=pairedValues({
    title:'Windbreak',stages:[
        ['Imported settings',7],
        ['Tree source',5],
        ['Authored tree',15],
        ['Scaled tree',15],
        ['Unedited tree',15],
        ['Snap to terrain',15],
        ['Appended tree',15],
        ['Rotated tree',15],
        ['Grass',26],
        ['Grass copy',26],
        ['Original density',9],
        ['Original detail',14],
        ['Painted detail',15],
        ['Grass settings',9],
        ['Resized density',9],
        ['New density',9],
        ['Imported layer',31],['Source seam',140],
        ['New layer',31],['Configured layer',31],['Expanded grid',7],['Retained weights',90],
        ['Packed maps',14],['Layer events',14],
        ...Array.from({length:24},(_,i)=>[
            ['Stroke '+i,175],['Control '+i,14],['Events '+i,14]
        ]).flat(),
        ['Unchanged source',140],['Painted seam',175],['Quantization',15],
        ['Snapshot',15],['Quantized maps',14],['Map callback',14],['Deferred height',14],
        ['Height sync',14],['Hole callback',14],['Unsubscribed height',14],
        ['Scratch settings',7],['Scratch initial',16],['Copied cells',16],
        ['Resized grid',7],['Resized weights',80],['Reduced grid',7],['Reduced weights',24],
        ['Final control',7],['Unsubscribed texture',14],
        ['Render formats',14],['Height copy',3],['Height sync transfer',2],['Hole copy',3],['Control copy',48],
        ['Scatter modes',6],['Shared height samples',114],['Mixed writes',36],['Dirty regions',36]
    ],checks:100,methods:22,
    sources:['Players/Windbreak/Runtime/WindbreakTrial.cs','Players/Windbreak/Editor/WindbreakExport.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.00001
});
