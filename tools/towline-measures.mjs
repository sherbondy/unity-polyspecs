import {pairedValues} from './paired-values.mjs';

export const {capture:captureTowline,verify:verifyTowline,checkLayout}=pairedValues({
    title:'Towline',stages:[
        ['Hand input',86],
        ['One hand',301],
        ['Two hands',43],
        ['Twist and scale',559],
        ['Stretch',43],
        ['Minimum',43],
        ['Maximum',43],
        ['Release',129],
        ['Constrained climb',387],
        ['Hand over hand',301],
        ['Release second hand',43],
        ['Release first hand',129],
        ['Gravity',1161],
        ['Jump and land',2237]
    ],
    checks:147,methods:333,calls:303,
    sources:['Players/Towline/Runtime/TowlineTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.0005
});
