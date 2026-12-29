import {pairedValues} from './paired-values.mjs';

export const {capture:captureTypeset,verify:verifyTypeset,checkLayout}=pairedValues({
    title:'Typeset',stages:[
        ['Edit and undo',77],
        ['Word selection',126],
        ['Paragraphs',105],
        ['Supplementary characters',84],
        ['Line geometry',84],
        ['Key events',49],
        ['Pointer selection',91],
        ['Unicode text elements',36],
        ['Source and rendered selections',168]
    ],checks:156,methods:60,
    sources:['Players/Typeset/Runtime/TypesetTrial.cs','Players/Typeset/Editor/TypesetExport.cs'],
    accept:(a,b)=>a===b
});
