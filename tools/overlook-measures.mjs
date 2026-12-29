import {pairedValues} from './paired-values.mjs';

const sections=[
    ['Enabled views',5],['Authoring',53],['Optics',3249],['Overrides',53],['Copy',53],
    ['Nested transform',16],['Sorting reset',8],['Camera reset',53],['Restored view',22],
    ['Scene mask',3],['Camera type',8],['Global sorting',20],['Attachments',14],['Commands',4],
    ...Array.from({length:14},(_,i)=>['Frame '+(i+1),i<2?19:38])
];

export const {capture:captureOverlook,verify:verifyOverlook,checkLayout}=pairedValues({
    title:'Overlook',stages:sections,checks:6,methods:18,
    sources:['Players/Overlook/Runtime/OverlookTrial.cs','Runtime/OpticsProbe.cs'],
    accept:(a,b,i)=>{
        if([0,9,10,13].includes(i))return a===b;
        return Math.abs(a-b)<.00015+.000003*Math.abs(a);
    }
});
