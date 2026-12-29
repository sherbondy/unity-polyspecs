import {pairedValues} from './paired-values.mjs';

export const {capture:captureBeacons,verify:verifyBeacons,checkLayout}=pairedValues({
    title:'Beacons',stages:[
        ['Idle',17],
        ['Left hand',17],
        ['Two hands',17],
        ['Left controller connected',17],
        ['Pose without flag',17],
        ['Right controller connected',17],
        ['Tracking flag',17],
        ['Left hand fallback',17],
        ['No right input',17],
        ['Disabled manager',17],
        ['Reactivation',17],
        ['Mixed input',17],
        ['Suspend',17],
        ['Resume',17],
        ['Remove',17],
        ['Unsubscribe',17]
    ],
    checks:109,methods:79,calls:145,
    sources:['Players/Beacons/Runtime/BeaconsTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.0001
});
