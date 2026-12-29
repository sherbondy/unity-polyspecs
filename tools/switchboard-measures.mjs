import {pairedValues} from './paired-values.mjs';

export const {capture:captureSwitchboard,verify:verifySwitchboard,checkLayout}=pairedValues({
    title:'Switchboard',stages:[
        ['Discovery',8],
        ['Local source',17],
        ['Derived type',26],
        ['Start',26],
        ['Stop',26],
        ['Isolated proxy',26],
        ['Destroy',26],
        ['Stale handle',26],
        ['Recreate',26],
        ['Invalid types',27],
        ['Shutdown',26],
        ['Final inventory',26]
    ],
    checks:128,methods:71,calls:65,
    sources:['Players/Switchboard/Runtime/SwitchboardTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=0
});
