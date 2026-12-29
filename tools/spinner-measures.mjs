import {pairedValues} from './paired-values.mjs';

export const {capture:captureSpinner,verify:verifySpinner,checkLayout}=pairedValues({
    title:'Spinner',stages:[
        ['Rotated frame',192],
        ['World force',192],
        ['Relative force',192],
        ['Instant impulse',192],
        ['At a position',192],
        ['Forces before sleep',192],
        ['Wake by impulse',192],
        ['Override the mass centre',192],
        ['Turn and move',192],
        ['Kinematic body',192],
        ['Disable simulation',192],
        ['Restart with drag',192],
        ['Freeze an axis',192],
        ['Release and recover',192]
    ],
    checks:240,methods:11,calls:83,
    sources:['Players/Spinner/Runtime/SpinnerTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.0005
});
