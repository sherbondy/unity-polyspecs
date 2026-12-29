import {pairedValues} from './paired-values.mjs';

export const {capture:captureCanopy,verify:verifyCanopy,checkLayout}=pairedValues({
    title:'Canopy',stages:[
        ...['Single image','Sheet list','Atlas lookup','Sheet reference',
            'Atlas reference','Named sheet sprite','Named atlas sprite'].map(title=>[title,94]),
        ['Atlas membership and cloned sprite',69],
        ['Bundled sheet order',126],['All atlas members',99]
    ],checks:36,methods:12,
    sources:['Players/Canopy/Runtime/CanopyTrial.cs','Players/Canopy/Editor/CanopyExport.cs'],
    accept:(a,b,stage,i)=>Math.abs(a-b)<=(stage<7&&i>=83?.0001:0)
});
