import {pairedValues} from './paired-values.mjs';

export const {capture:captureGimbal,verify:verifyGimbal,checkLayout}=pairedValues({
    title:'Gimbal',stages:[
        ['Initialize',5],
        ['Sample 1',73],
        ['Sample 2',73],
        ['Sample 3',73],
        ['Sample 4',73],
        ['Sample 5',73],
        ['Sample 6',73],
        ['Sample 7',73],
        ['Sample 8',73],
        ['Sample 9',73],
        ['Sample 10',73],
        ['Sample 11',73],
        ['Sample 12',73],
        ['Disable',5],
        ['Reacquire',5],
        ['Shutdown',5]
    ],
    checks:221,methods:350,calls:295,
    sources:['Players/Gimbal/Runtime/GimbalTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.0001
});
