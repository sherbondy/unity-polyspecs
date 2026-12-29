import {pairedValues} from './paired-values.mjs';

export const {capture:captureHarbour,verify:verifyHarbour,checkLayout}=pairedValues({
    title:'Harbour',stages:[
        ['Exclusive physics worlds',13],
        ['Queued activation',12],
        ['Additive isolation',16],
        ['Unload a visitor',10],
        ['Unload an owner',11],
        ['Release the shared world',2],
        ['Release the other world',2],
        ['Reload without scopes',4],
        ['Final scene',5]
    ],
    checks:26,methods:9,calls:45,
    sources:['Players/Harbour/Runtime/HarbourTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.0001
});
