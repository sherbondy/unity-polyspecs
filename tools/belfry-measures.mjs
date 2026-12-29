import {pairedValues} from './paired-values.mjs';

export const {capture:captureBelfry,verify:verifyBelfry,checkLayout}=pairedValues({
    title:'Belfry',stages:[
        ['Rig',57],
        ['Acquire',63],
        ['Link',57],
        ['Pair',63],
        ['Spread',57],
        ['Scale',57],
        ['Turn',57],
        ['Hand-off',57],
        ['Target pose',57],
        ['Fixed grips',57],
        ['Prediction',63],
        ['Velocity mode',60],
        ['Add transformer',57],
        ['Drop callback',57],
        ['Acquire for throw',57],
        ['Swing one',57],
        ['Swing two',57],
        ['Swing three',57],
        ['Release',63],
        ['Cancel',57],
        ['Leave detached',57],
        ['Final',57]
    ],
    checks:165,methods:401,calls:340,
    sources:['Players/Belfry/Runtime/BelfryTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.0001
});
