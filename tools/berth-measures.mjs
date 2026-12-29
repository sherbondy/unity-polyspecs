import {pairedValues} from './paired-values.mjs';

export const {capture:captureBerth,verify:verifyBerth,checkLayout}=pairedValues({
    title:'Berth',stages:[
        ['Authored override',34],
        ['Reorder',33],
        ['Nest',34],
        ['Rebuild',34],
        ['Lid',34],
        ['Refresh',34],
        ['Toggle',34],
        ['Replace sensor',34],
        ['Restore sensor',34],
        ['Manual grab',34],
        ['Redirect signal',34],
        ['Arm',34],
        ['Approach',34],
        ['Contact',34],
        ['Priority',34],
        ['Highest only',34],
        ['Clear priority',34],
        ['Release',34],
        ['Reactivate',34],
        ['Final',34]
    ],
    checks:130,methods:267,calls:225,
    sources:['Players/Berth/Runtime/BerthTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.0001
});
