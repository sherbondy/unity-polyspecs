import {pairedValues} from './paired-values.mjs';

export const {capture:captureMooring,verify:verifyMooring,checkLayout}=pairedValues({
    title:'Mooring',stages:[
        ['Priority and identity',38],
        ['Ground position',38],
        ['Yaw and scale',38],
        ['Tilt and forward',38],
        ['Controller sizing',38],
        ['Constraint handoff',38],
        ['Preparation',38],
        ['Moving',38],
        ['Queued provider step',38],
        ['Deferred end',38],
        ['Teleport',38],
        ['Snap turn',38],
        ['Continuous turn',456],
        ['Continuous walk',760],
        ['Release',114],
        ['Disabled queue',38],
        ['Controller reacquisition',38],
        ['Unsubscribe',38]
    ],
    checks:210,methods:242,calls:255,
    sources:['Players/Mooring/Runtime/MooringTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.0004
});
