import {pairedValues} from './paired-values.mjs';

export const {capture:captureKeel,verify:verifyKeel,checkLayout}=pairedValues({
    title:'Keel',stages:[
        ['Cargo settings',16],['Initial pose',17],['Auto mass',17],['Configured',16],
        ['Off world',16],['Kinematic',16],['Dynamic',16],['Sleep and wake',4],
        ['Set rotation',7],['Velocity',17],['Local and world',28],['Applied force',17],
        ['Applied impulse',17],['After step',17],['Before move',17],['After move',17],
        ['Grouped angle',17],['Moved rotation',17],['Grouped rotation',17],['Shapes',14],
        ['Casts',100],['Overlaps',13],['Separation',18],['Passenger',17],
        ['Contacts',40],['Default movement',18],['Slope filter',18],['Climb',27],
        ['First impact',27],['Shallow limit',27],['Trigger filter',18],['Isolated cast',27],
        ['All colliders',27],['Anchor',27],['Resting anchor',27],['Unanchored',27],
        ['Gravity slip',27],['Immediate',27],['Queued',27],['Final pose',17],
        ...Array.from({length:12},(_,i)=>['Compound body '+(i+1),25]),
        ['Starting mass',13],
        ['Explicit mass in auto mode',13],
        ['Resize',13],
        ['Move offset',13],
        ['Make trigger',13],
        ['Trigger density',13],
        ['Make solid',13],
        ['Disable collider',13],
        ['Enable collider',13],
        ['Manual mass mode',13],
        ['Explicit mass',13],
        ['Change pivot',13],
        ['Change bounds',13],
        ['Manual density',13],
        ['Manual trigger',13],
        ['Automatic trigger',13],
        ['Restore collider',13],
        ['Physics step',13]
    ],
    checks:41,methods:21,
    sources:['Players/Keel/Runtime/KeelTrial.cs','Players/Keel/Editor/KeelExport.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.00015+.000005*Math.abs(a)
});
