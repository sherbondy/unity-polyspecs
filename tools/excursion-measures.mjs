import {pairedValues} from './paired-values.mjs';

export const {capture:captureExcursion,verify:verifyExcursion,checkLayout}=pairedValues({
    title:'Excursion',stages:[
        ['Profile registration and isolation',96],
        ['Bounds and settings diagnostics',222],
        ['Obstacle shapes, carving and velocity',256],
        ['Speed, dimensions and priorities',54],
        ['Steer, stop, displace and take control',1131],
        ['Manual velocity and scale',899],
        ['Warp and release the corridor',928],
        ['Transform handoff and area masks',1073]
    ],
    checks:307,methods:15,calls:137,
    sources:['Players/Excursion/Runtime/ExcursionTrial.cs'],
    // A row includes both poses, the goal, steering target, actual and
    // requested velocity, distance, six flags and rotation. Compare those
    // against the same instant in the independent macOS recording.
    accept:(a,b,stage,i)=>stage===1||stage>=4&&i%29>=19&&i%29<25?
        a===b:Math.abs(a-b)<=.00002
});
