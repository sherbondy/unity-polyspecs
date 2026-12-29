import {pairedValues} from './paired-values.mjs';

export const {capture:captureTincture,verify:verifyTincture,checkLayout}=pairedValues({
    title:'Tincture',stages:[
        ['Custom target settings',7],
        ...['Clear','Seed','Feedback','Second update','Update zone','Full image','New clear color',
            'Masked sum','Separate alpha','Property mask','Minimum','Reverse subtraction','Preserve all channels']
            .flatMap(name=>['surface','buffer'].map(slot=>[name+' '+slot,17*17*4]))
    ],checks:36,methods:12,
    sources:['Players/Tincture/Runtime/TinctureTrial.cs','Players/Tincture/Editor/TinctureExport.cs'],
    accept:(a,b,stage)=>Math.abs(a-b)<=(stage===0?0:1)
});
