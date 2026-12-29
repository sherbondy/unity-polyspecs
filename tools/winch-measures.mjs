import {pairedValues} from './paired-values.mjs';

export const {capture:captureWinch,verify:verifyWinch,checkLayout}=pairedValues({
    title:'Winch',stages:[
        ['Rest frames',286],
        ['Manual offset',286],
        ['New owner pose',286],
        ['New support pose',286],
        ['Anchor change',286],
        ['Automatic calibration',286],
        ['Detach from support',286],
        ['World frame',286],
        ['Reconnect',286],
        ['Rotate the mount',286]
    ],
    checks:112,methods:11,calls:66,
    sources:['Players/Winch/Runtime/WinchTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.0005
});
